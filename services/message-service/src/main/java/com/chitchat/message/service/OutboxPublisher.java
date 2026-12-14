package com.chitchat.message.service;

import com.chitchat.message.domain.OutboxEntry;
import com.chitchat.message.domain.OutboxRepository;
import org.springframework.stereotype.Component;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;

/**
 * The write half of the transactional outbox.
 *
 * <p>Call this instead of {@code nats.publish(...)} from anything that also
 * touches the database. The event is queued as a row in the caller's own
 * transaction, so it becomes publishable at exactly the moment the change it
 * describes becomes visible — and disappears if that transaction rolls back.
 *
 * <p>Publishing directly from inside a transaction, which is what this replaces,
 * had the opposite property: subscribers were told about a message before it
 * was committed, and kept that message if the commit then failed.
 */
@Component
public class OutboxPublisher {
    private final OutboxRepository outbox;
    private final OutboxRelay relay;

    public OutboxPublisher(OutboxRepository outbox, OutboxRelay relay) {
        this.outbox = outbox;
        this.relay = relay;
    }

    /**
     * Queues an event for publication once the current transaction commits.
     *
     * <p>The relay is nudged on commit rather than waited for, so the caller
     * still returns as soon as its own work is durable. The nudge is only a
     * latency optimisation: the relay's periodic sweep would pick the row up
     * anyway, which is what covers an instance that dies between commit and
     * publish.
     */
    public void publish(String subject, byte[] payload) {
        outbox.save(new OutboxEntry(subject, payload));
        nudgeAfterCommit();
    }

    private void nudgeAfterCommit() {
        if (!TransactionSynchronizationManager.isSynchronizationActive()) {
            // No surrounding transaction: the row above is already committed.
            relay.nudge();
            return;
        }
        TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
            @Override
            public void afterCommit() {
                relay.nudge();
            }
        });
    }
}
