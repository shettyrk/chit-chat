package com.chitchat.call.domain;

public enum ParticipantState {
    /** Row exists and the invite has been published. */
    INVITED,
    /** The device acknowledged and is showing the incoming-call UI. */
    RINGING,
    /** Accepted and exchanging media. */
    JOINED,
    /** Was in the call and hung up. */
    LEFT,
    DECLINED
}
