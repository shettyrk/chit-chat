package com.chitchat.user.service;

import com.chitchat.user.domain.User;
import com.chitchat.user.domain.UserReport;
import com.chitchat.user.domain.UserReportRepository;
import com.chitchat.user.domain.UserRepository;
import com.chitchat.user.dto.UserDtos;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.util.Map;
import java.util.Set;

/**
 * Blocking and reporting.
 *
 * <p>message-service reads {@code user_blocked_users} directly with a short
 * cache TTL, so a block takes effect there within about 30 seconds.
 */
@Service
public class ModerationService {
    private final UserRepository users;
    private final UserReportRepository reports;

    public ModerationService(UserRepository users, UserReportRepository reports) {
        this.users = users;
        this.reports = reports;
    }

    @Transactional(readOnly = true)
    public Set<Long> blocks(Long currentUserId) {
        return Set.copyOf(requireUser(currentUserId).getBlockedUserIds());
    }

    @Transactional
    public Set<Long> block(Long currentUserId, Long targetUserId) {
        if (currentUserId.equals(targetUserId)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Cannot block yourself");
        }
        if (!users.existsById(targetUserId)) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "User not found");
        }
        User owner = requireUser(currentUserId);
        owner.getBlockedUserIds().add(targetUserId);
        return Set.copyOf(users.save(owner).getBlockedUserIds());
    }

    @Transactional
    public Set<Long> unblock(Long currentUserId, Long targetUserId) {
        User owner = requireUser(currentUserId);
        owner.getBlockedUserIds().remove(targetUserId);
        return Set.copyOf(users.save(owner).getBlockedUserIds());
    }

    @Transactional
    public Map<String, Object> report(Long currentUserId, UserDtos.ReportRequest request) {
        if (currentUserId.equals(request.reportedUserId())) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Cannot report yourself");
        }
        if (!users.existsById(request.reportedUserId())) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "User not found");
        }
        UserReport report = new UserReport();
        report.setReporterId(currentUserId);
        report.setReportedUserId(request.reportedUserId());
        report.setChatId(request.chatId());
        report.setReason(
                request.reason() == null || request.reason().isBlank()
                        ? "No reason provided"
                        : request.reason().trim()
        );
        UserReport saved = reports.save(report);
        return Map.of("id", saved.getId(), "status", "received");
    }

    private User requireUser(Long userId) {
        return users.findById(userId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "User not found"));
    }
}
