package com.chitchat.call.domain;

/**
 * Call lifecycle.
 *
 * <pre>
 *   RINGING ──accept──▶ ACTIVE ──end──▶ ENDED
 *      │                   │
 *      ├──decline──▶ DECLINED
 *      ├──timeout──▶ MISSED
 *      └──error────▶ FAILED ◀───────────┘
 * </pre>
 */
public enum CallStatus {
    RINGING,
    ACTIVE,
    ENDED,
    MISSED,
    DECLINED,
    FAILED;

    public boolean isTerminal() {
        return this == ENDED || this == MISSED || this == DECLINED || this == FAILED;
    }
}
