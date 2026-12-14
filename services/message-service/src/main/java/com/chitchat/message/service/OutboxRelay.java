package com.chitchat.message.service;

import com.chitchat.common.config.ChitChatProperties;
import com.chitchat.common.messaging.EventStreams;
import com.chitchat.message.domain.OutboxEntry;
import com.chitchat.message.domain.OutboxRepository;
import io.micrometer.core.instrument.MeterRegistry;
import io.nats.client.Connection;
import io.nats.client.JetStream;
import io.nats.client.PublishOptions;
import jakarta.annotation.PreDestroy;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.data.domain.PageRequest;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.transaction.support.TransactionTemplate;

import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;

/**
 * The read half of the transactional outbox: moves committed events to NATS.
 *
 * <p>Two things drive it. {@link #nudge()} runs immediately after a commit, so
 * the happy path adds no meaningful latency to a send. {@link #sweep()} runs on
 * a timer and is the part that actually provides the guarantee — it is what
 * picks up rows left behind by an instance that died between committing a
 * message and publishing it.
 *
 * <p>Events on the persisted subjects go through JetStream and are only marked
 * published once the server acknowledges them. Everything else is a core
 * publish followed by a {@code flush}, which is the weaker confirmation core
 * NATS can offer: the server received the frame, but did not store it.
 */
@Component
public class OutboxRelay {
    private static final Logger log = LoggerFactory.getLogger(OutboxRelay.class);

    /** Attempt count past which a stuck row stops being a warning and becomes an error. */
    private static final int ESCALATE_AFTER_ATTEMPTS = 10;

    private final OutboxRepository outbox;
    private final Connection nats;
    private final TransactionTemplate transactions;
    private final JetStream jetStream;
    private final int batchSize;
    private final Duration flushTimeout;
    private final Duration keepPublishedFor;

    /**
     * Single thread on purpose. Concurrency across instances comes from
     * {@code SKIP LOCKED}, not from threads within one instance, and one
     * publisher thread keeps a chat's events in the order they were committed.
     */
    private final ExecutorService worker = Executors.newSingleThreadExecutor(runnable -> {
        Thread thread = new Thread(runnable, "outbox-relay");
        thread.setDaemon(true);
        return thread;
    });

    /** Coalesces a burst of nudges into a single pending drain. */
    private final AtomicBoolean drainQueued = new AtomicBoolean();
    private volatile boolean running = true;

    public OutboxRelay(
            OutboxRepository outbox,
            Connection nats,
            TransactionTemplate transactions,
            ChitChatProperties properties,
            MeterRegistry meters,
            @Value("${chitchat.outbox.batch-size:200}") int batchSize,
            @Value("${chitchat.outbox.flush-timeout:5s}") Duration flushTimeout,
            @Value("${chitchat.outbox.keep-published-for:1h}") Duration keepPublishedFor
    ) {
        this.outbox = outbox;
        this.nats = nats;
        this.transactions = transactions;
        this.batchSize = batchSize;
        this.flushTimeout = flushTimeout;
        this.keepPublishedFor = keepPublishedFor;
        this.jetStream = properties.getNats().getJetstream().isEnabled() ? openJetStream(nats) : null;

        // Backlog depth is the signal that matters here: a rising pending count
        // means events are committed but not reaching anyone.
        meters.gauge("chitchat.outbox.pending", this, relay -> relay.outbox.countByPublishedAtIsNull());
    }

    private static JetStream openJetStream(Connection nats) {
        try {
            return nats.jetStream();
        } catch (Exception ex) {
            throw new IllegalStateException("Unable to open a JetStream context", ex);
        }
    }

    /** Asks the relay to drain now. Returns immediately. */
    public void nudge() {
        if (!running || !drainQueued.compareAndSet(false, true)) {
            return;
        }
        try {
            worker.execute(() -> {
                // Cleared first so a nudge arriving mid-drain queues another pass.
                drainQueued.set(false);
                drain();
            });
        } catch (Exception ex) {
            drainQueued.set(false);
            if (running) {
                log.warn("Could not schedule an outbox drain; the periodic sweep will cover it", ex);
            }
        }
    }

    /**
     * Safety net. Covers rows whose nudge was lost with the instance that
     * created them, and retries anything that failed to publish.
     */
    @Scheduled(
            initialDelayString = "${chitchat.outbox.sweep-interval:PT2S}",
            fixedDelayString = "${chitchat.outbox.sweep-interval:PT2S}"
    )
    public void sweep() {
        nudge();
    }

    /** Drops published rows once they are no longer useful for debugging. */
    @Scheduled(
            initialDelayString = "${chitchat.outbox.cleanup-interval:PT10M}",
            fixedDelayString = "${chitchat.outbox.cleanup-interval:PT10M}"
    )
    public void cleanup() {
        try {
            Integer removed = transactions.execute(status ->
                    outbox.deletePublishedBefore(Instant.now().minus(keepPublishedFor)));
            if (removed != null && removed > 0) {
                log.debug("Removed {} published outbox rows", removed);
            }
        } catch (Exception ex) {
            log.warn("Outbox cleanup failed; will retry", ex);
        }
    }

    private void drain() {
        while (running) {
            BatchResult result;
            try {
                result = transactions.execute(status -> publishBatch());
            } catch (Exception ex) {
                // Database trouble. The next sweep retries; nothing is lost
                // because nothing was marked published.
                log.warn("Outbox drain failed; will retry on the next sweep", ex);
                return;
            }
            if (result == null || !result.shouldContinue(batchSize)) {
                return;
            }
        }
    }

    /**
     * Publishes one claimed batch. Runs inside a transaction, so the rows stay
     * locked until their published/failed state is committed.
     */
    private BatchResult publishBatch() {
        List<OutboxEntry> batch = outbox.claimPending(PageRequest.of(0, batchSize));
        if (batch.isEmpty()) {
            return new BatchResult(0, 0);
        }

        List<OutboxEntry> awaitingFlush = new ArrayList<>();
        int published = 0;

        for (OutboxEntry entry : batch) {
            try {
                if (jetStream != null && EventStreams.isPersisted(entry.getSubject())) {
                    // The row id as Nats-Msg-Id: a retry after a lost ack is
                    // collapsed by the stream's duplicate window instead of
                    // producing a second notification.
                    jetStream.publish(
                            entry.getSubject(),
                            entry.getPayload(),
                            PublishOptions.builder().messageId(String.valueOf(entry.getId())).build()
                    );
                    entry.markPublished();
                    published++;
                } else {
                    nats.publish(entry.getSubject(), entry.getPayload());
                    awaitingFlush.add(entry);
                }
            } catch (Exception ex) {
                recordFailure(entry, ex.toString());
            }
        }

        if (!awaitingFlush.isEmpty()) {
            try {
                // Round-trip to the server: confirms it accepted the frames
                // above rather than them sitting in a local buffer.
                nats.flush(flushTimeout);
                awaitingFlush.forEach(OutboxEntry::markPublished);
                published += awaitingFlush.size();
            } catch (Exception ex) {
                String reason = "NATS flush failed: " + ex;
                awaitingFlush.forEach(entry -> recordFailure(entry, reason));
            }
        }

        outbox.saveAll(batch);
        return new BatchResult(batch.size(), published);
    }

    private void recordFailure(OutboxEntry entry, String reason) {
        entry.markFailed(reason);
        if (entry.getAttempts() >= ESCALATE_AFTER_ATTEMPTS) {
            log.error("Outbox entry {} on {} has failed {} times: {}",
                    entry.getId(), entry.getSubject(), entry.getAttempts(), reason);
        } else {
            log.warn("Outbox entry {} on {} failed to publish: {}",
                    entry.getId(), entry.getSubject(), reason);
        }
    }

    @PreDestroy
    void shutdown() {
        running = false;
        worker.shutdown();
        try {
            if (!worker.awaitTermination(10, TimeUnit.SECONDS)) {
                worker.shutdownNow();
            }
        } catch (InterruptedException ex) {
            Thread.currentThread().interrupt();
            worker.shutdownNow();
        }
    }

    /**
     * Outcome of one batch. Draining continues only while batches come back
     * full <em>and</em> are making progress — otherwise a batch of permanently
     * failing rows would spin the worker thread instead of waiting for the
     * next sweep.
     */
    private record BatchResult(int claimed, int published) {
        boolean shouldContinue(int batchSize) {
            return claimed == batchSize && published > 0;
        }
    }
}
