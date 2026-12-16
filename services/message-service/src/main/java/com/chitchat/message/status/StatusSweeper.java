package com.chitchat.message.status;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

import java.time.Duration;

/**
 * Deletes expired statuses. Reads already ignore them; this only reclaims space,
 * so it runs hourly and keeps an hour of grace for clients mid-view.
 */
@Component
class StatusSweeper {
    private static final Logger log = LoggerFactory.getLogger(StatusSweeper.class);
    private static final Duration GRACE = Duration.ofHours(1);

    private final StatusService statuses;

    StatusSweeper(StatusService statuses) {
        this.statuses = statuses;
    }

    @Scheduled(fixedDelayString = "PT1H", initialDelayString = "PT5M")
    void purge() {
        int removed = statuses.purgeExpired(GRACE);
        if (removed > 0) {
            log.info("Purged {} expired status updates", removed);
        }
    }
}
