package com.chitchat.message.domain;

public enum MessageType {
    TEXT,
    IMAGE,
    VIDEO,
    AUDIO,
    FILE,
    /** System-generated entry summarising a voice or video call. */
    CALL
}
