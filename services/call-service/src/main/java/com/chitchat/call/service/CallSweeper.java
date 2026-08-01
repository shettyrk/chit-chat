package com.chitchat.call.service;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

/**
 * Closes calls whose clients went away without hanging up.
 *
 * <p>Without this, a caller who force-quits leaves a row RINGING forever, and
 * {@code countLiveCallsInChat} would then block every future call in that chat.
 */
@Component
public class CallSweeper {
    private static final Logger log = LoggerFactory.getLogger(CallSweeper.class);

    private final CallService calls;

    public CallSweeper(CallService calls) {
        this.calls = calls;
    }

    /**
     * Runs often enough that the effective ring timeout is close to the
     * configured value.
     */
    @Scheduled(fixedDelayString = "${chitchat.call.sweep-interval:PT10S}")
    public void sweep() {
        try {
            int missed = calls.expireRingingCalls();
            int overrun = calls.expireLongRunningCalls();
            if (missed > 0 || overrun > 0) {
                log.info("Call sweep: {} marked missed, {} closed for exceeding max duration", missed, overrun);
            }
        } catch (Exception ex) {
            // A scheduled task that throws is silently cancelled by Spring.
            log.error("Call sweep failed", ex);
        }
    }
}
