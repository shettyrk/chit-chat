package com.chitchat.common.messaging;

import io.nats.client.Connection;
import io.nats.client.JetStreamApiException;
import io.nats.client.JetStreamManagement;
import io.nats.client.api.RetentionPolicy;
import io.nats.client.api.StorageType;
import io.nats.client.api.StreamConfiguration;
import jakarta.annotation.PostConstruct;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

import java.time.Duration;

/**
 * Creates the JetStream streams the platform relies on.
 *
 * <p>Runs on every service that holds a NATS connection and is idempotent, so
 * whichever instance starts first wins and the rest reconcile to the same
 * configuration. That is preferable to a provisioning step the deployment has
 * to remember to run.
 *
 * <p>Startup fails if the stream cannot be created. That is deliberate: the
 * outbox relay treats a JetStream ack as proof an event is durable, so a
 * service that silently fell back to core NATS would keep reporting messages as
 * delivered while dropping them. If you genuinely want the old at-most-once
 * behaviour, turn it off with {@code chitchat.nats.jetstream.enabled=false}
 * rather than letting it fail open.
 */
public class JetStreamProvisioner {
    private static final Logger log = LoggerFactory.getLogger(JetStreamProvisioner.class);

    /** JetStream API error code for "stream name already in use". */
    private static final int STREAM_NAME_IN_USE = 10058;

    private final Connection nats;
    private final Duration retention;
    private final Duration duplicateWindow;

    public JetStreamProvisioner(Connection nats, Duration retention, Duration duplicateWindow) {
        this.nats = nats;
        this.retention = retention;
        this.duplicateWindow = duplicateWindow;
    }

    @PostConstruct
    public void provision() {
        StreamConfiguration configuration = StreamConfiguration.builder()
                .name(EventStreams.NOTIFICATIONS)
                .subjects(EventStreams.NOTIFICATION_SUBJECTS.toArray(String[]::new))
                .storageType(StorageType.File)
                .retentionPolicy(RetentionPolicy.Limits)
                // A push that is days late is worse than no push, so old events
                // age out rather than being replayed to a returning consumer.
                .maxAge(retention)
                // The outbox stamps Nats-Msg-Id with the row id, so a relay that
                // retries after a lost ack does not produce a second push.
                .duplicateWindow(duplicateWindow)
                .build();

        try {
            JetStreamManagement management = nats.jetStreamManagement();
            try {
                management.addStream(configuration);
                log.info("Created JetStream stream {}", EventStreams.NOTIFICATIONS);
            } catch (JetStreamApiException ex) {
                if (ex.getApiErrorCode() != STREAM_NAME_IN_USE) {
                    throw ex;
                }
                // Another instance created it, or an older build left different
                // settings behind. Reconcile to what this build expects.
                management.updateStream(configuration);
                log.info("JetStream stream {} already present; configuration reconciled",
                        EventStreams.NOTIFICATIONS);
            }
        } catch (Exception ex) {
            throw new IllegalStateException(
                    "Unable to provision JetStream stream " + EventStreams.NOTIFICATIONS
                            + ". Is the NATS server running with JetStream enabled (-js)? "
                            + "Set chitchat.nats.jetstream.enabled=false to run without durable events.",
                    ex
            );
        }
    }
}
