package com.chitchat.message.status;

import com.chitchat.common.crypto.PayloadCipher;
import com.chitchat.message.media.MediaUrlSigner;
import com.chitchat.message.service.BlockRegistry;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.Collection;
import java.util.Comparator;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;

/** Status updates: post, list the feed, record views, delete. */
@Service
public class StatusService {
    private static final String MEDIA_PREFIX = "/api/media/";

    private final StatusRepository statuses;
    private final StatusViewRepository views;
    private final StatusAudience audience;
    private final BlockRegistry blocks;
    private final PayloadCipher cipher;
    private final MediaUrlSigner mediaUrls;
    private final Duration ttl;
    private final Clock clock;

    public StatusService(
            StatusRepository statuses,
            StatusViewRepository views,
            StatusAudience audience,
            BlockRegistry blocks,
            PayloadCipher cipher,
            MediaUrlSigner mediaUrls,
            @Value("${chitchat.status.ttl:24h}") Duration ttl,
            Clock clock
    ) {
        this.statuses = statuses;
        this.views = views;
        this.audience = audience;
        this.blocks = blocks;
        this.cipher = cipher;
        this.mediaUrls = mediaUrls;
        this.ttl = ttl;
        this.clock = clock;
    }

    @Transactional
    public StatusDtos.StatusView create(Long authorId, StatusDtos.CreateStatusRequest request) {
        String content = request.content() == null ? null : request.content().strip();
        String mediaUrl = mediaUrls.canonical(request.mediaUrl());

        if (request.type() == StatusType.TEXT) {
            if (content == null || content.isEmpty()) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Text statuses need content");
            }
            mediaUrl = null;
        } else if (mediaUrl == null || !mediaUrl.startsWith(MEDIA_PREFIX)) {
            // Only files uploaded through this service, never arbitrary URLs.
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Photo and video statuses need an uploaded mediaUrl");
        }

        Instant now = clock.instant();
        StatusEntity status = new StatusEntity();
        status.setId(UUID.randomUUID().toString());
        status.setAuthorId(authorId);
        status.setType(request.type());
        status.setContent(content == null || content.isEmpty() ? null : cipher.encryptText(content));
        status.setMediaUrl(mediaUrl);
        status.setBackgroundColor(request.type() == StatusType.TEXT ? request.backgroundColor() : null);
        status.setCreatedAt(now);
        status.setExpiresAt(now.plus(ttl));
        statuses.save(status);
        return view(status, true, 0L);
    }

    @Transactional(readOnly = true)
    public StatusDtos.StatusFeed feed(Long viewerId) {
        Instant now = clock.instant();

        List<StatusEntity> mine = statuses.findLive(List.of(viewerId), now);
        Map<String, Long> counts = viewCounts(mine.stream().map(StatusEntity::getId).toList());
        List<StatusDtos.StatusView> mineViews = mine.stream()
                .map(status -> view(status, true, counts.getOrDefault(status.getId(), 0L)))
                .toList();

        Set<Long> blockedByMe = blocks.blockedBy(viewerId);
        List<Long> authors = audience.visibleAuthors(viewerId).stream()
                .filter(authorId -> !blockedByMe.contains(authorId))
                .filter(authorId -> !blocks.blockedBy(authorId).contains(viewerId))
                .toList();
        if (authors.isEmpty()) {
            return new StatusDtos.StatusFeed(mineViews, List.of());
        }

        List<StatusEntity> others = statuses.findLive(authors, now);
        Set<String> seen = others.isEmpty()
                ? Set.of()
                : new HashSet<>(views.viewedBy(viewerId, others.stream().map(StatusEntity::getId).toList()));

        // Oldest-first within an author (the order they are played in), and
        // authors ordered by their most recent update.
        Map<Long, List<StatusDtos.StatusView>> byAuthor = others.stream()
                .collect(Collectors.groupingBy(
                        StatusEntity::getAuthorId,
                        LinkedHashMap::new,
                        Collectors.mapping(status -> view(status, seen.contains(status.getId()), null), Collectors.toList())
                ));
        List<StatusDtos.AuthorStatuses> groups = byAuthor.entrySet().stream()
                .map(entry -> new StatusDtos.AuthorStatuses(entry.getKey(), entry.getValue()))
                .sorted(Comparator.comparing(
                        (StatusDtos.AuthorStatuses group) -> group.items().get(group.items().size() - 1).createdAt()
                ).reversed())
                .toList();
        return new StatusDtos.StatusFeed(mineViews, groups);
    }

    @Transactional
    public void markViewed(Long viewerId, String statusId) {
        StatusEntity status = requireVisible(viewerId, statusId);
        if (!status.getAuthorId().equals(viewerId)) {
            views.recordView(statusId, viewerId, clock.instant());
        }
    }

    @Transactional(readOnly = true)
    public List<StatusDtos.ViewerView> viewers(Long authorId, String statusId) {
        requireOwn(authorId, statusId);
        return views.findByStatusIdOrderByViewedAtDesc(statusId).stream()
                .map(view -> new StatusDtos.ViewerView(view.getViewerId(), view.getViewedAt()))
                .toList();
    }

    @Transactional
    public void delete(Long authorId, String statusId) {
        StatusEntity status = requireOwn(authorId, statusId);
        status.setDeletedAt(clock.instant());
    }

    /** Hard-deletes statuses past their expiry; views go with them by cascade. */
    @Transactional
    public int purgeExpired(Duration grace) {
        return statuses.deleteExpiredBefore(clock.instant().minus(grace));
    }

    // -- helpers ----------------------------------------------------------

    private StatusEntity requireVisible(Long viewerId, String statusId) {
        StatusEntity status = statuses.findById(statusId)
                .filter(found -> found.isLive(clock.instant()))
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Status not found"));
        boolean blocked = blocks.blockedBy(viewerId).contains(status.getAuthorId())
                || blocks.blockedBy(status.getAuthorId()).contains(viewerId);
        // Not found rather than forbidden: whether a status exists is itself private.
        if (blocked || !audience.canSee(viewerId, status.getAuthorId())) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Status not found");
        }
        return status;
    }

    private StatusEntity requireOwn(Long authorId, String statusId) {
        return statuses.findById(statusId)
                .filter(status -> status.getAuthorId().equals(authorId) && status.getDeletedAt() == null)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Status not found"));
    }

    private Map<String, Long> viewCounts(Collection<String> statusIds) {
        if (statusIds.isEmpty()) {
            return Map.of();
        }
        return views.countByStatus(statusIds).stream()
                .collect(Collectors.toMap(row -> (String) row[0], row -> ((Number) row[1]).longValue()));
    }

    private StatusDtos.StatusView view(StatusEntity status, boolean viewed, Long viewCount) {
        return new StatusDtos.StatusView(
                status.getId(),
                status.getAuthorId(),
                status.getType(),
                cipher.decryptText(status.getContent()),
                // Signed per read, exactly like message attachments.
                mediaUrls.sign(status.getMediaUrl()),
                status.getBackgroundColor(),
                status.getCreatedAt(),
                status.getExpiresAt(),
                viewed,
                viewCount
        );
    }
}
