package com.chitchat.user.push;

/** Which delivery service a token belongs to. Only EXPO is sent today. */
public enum PushPlatform {
    EXPO,
    FCM,
    APNS
}
