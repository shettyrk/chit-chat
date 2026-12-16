package com.chitchat.notification.push;

import java.util.List;

/** Mirrors user-service's internal push-targets response. */
public record PushTarget(Long userId, String name, List<Device> devices) {
    public record Device(String token, String platform) {
    }
}
