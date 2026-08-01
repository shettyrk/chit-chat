package com.chitchat.user.api;

import com.chitchat.user.dto.UserDtos;
import com.chitchat.user.service.ModerationService;
import jakarta.validation.Valid;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.Map;
import java.util.Set;

/** Blocking and reporting. */
@RestController
@RequestMapping("/api/users")
public class ModerationController {
    private final ModerationService moderation;

    public ModerationController(ModerationService moderation) {
        this.moderation = moderation;
    }

    @GetMapping("/blocks")
    public Set<Long> blocks(@RequestHeader("X-User-Id") Long currentUserId) {
        return moderation.blocks(currentUserId);
    }

    @PostMapping("/blocks/{userId}")
    public Set<Long> block(
            @RequestHeader("X-User-Id") Long currentUserId,
            @PathVariable("userId") Long userId
    ) {
        return moderation.block(currentUserId, userId);
    }

    @DeleteMapping("/blocks/{userId}")
    public Set<Long> unblock(
            @RequestHeader("X-User-Id") Long currentUserId,
            @PathVariable("userId") Long userId
    ) {
        return moderation.unblock(currentUserId, userId);
    }

    @PostMapping("/reports")
    public Map<String, Object> report(
            @RequestHeader("X-User-Id") Long currentUserId,
            @Valid @RequestBody UserDtos.ReportRequest request
    ) {
        return moderation.report(currentUserId, request);
    }
}
