package com.chitchat.message.status;

import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

/** 24-hour status updates. The gateway authenticates and sets X-User-Id. */
@RestController
@RequestMapping("/api/statuses")
public class StatusController {
    private final StatusService statuses;

    public StatusController(StatusService statuses) {
        this.statuses = statuses;
    }

    @GetMapping
    public StatusDtos.StatusFeed feed(@RequestHeader("X-User-Id") Long currentUserId) {
        return statuses.feed(currentUserId);
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    public StatusDtos.StatusView create(
            @RequestHeader("X-User-Id") Long currentUserId,
            @Valid @RequestBody StatusDtos.CreateStatusRequest request
    ) {
        return statuses.create(currentUserId, request);
    }

    @PostMapping("/{statusId}/views")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void markViewed(@RequestHeader("X-User-Id") Long currentUserId, @PathVariable String statusId) {
        statuses.markViewed(currentUserId, statusId);
    }

    @GetMapping("/{statusId}/views")
    public List<StatusDtos.ViewerView> viewers(
            @RequestHeader("X-User-Id") Long currentUserId,
            @PathVariable String statusId
    ) {
        return statuses.viewers(currentUserId, statusId);
    }

    @DeleteMapping("/{statusId}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void delete(@RequestHeader("X-User-Id") Long currentUserId, @PathVariable String statusId) {
        statuses.delete(currentUserId, statusId);
    }
}
