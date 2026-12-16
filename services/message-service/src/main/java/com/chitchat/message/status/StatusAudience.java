package com.chitchat.message.status;

import com.github.benmanes.caffeine.cache.Cache;
import com.github.benmanes.caffeine.cache.Caffeine;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;

import java.time.Duration;
import java.util.Set;

/**
 * Decides whose statuses a user may see, from the contacts user-service owns.
 *
 * <p>The rule is mutual saved contacts, the familiar default: you see someone's
 * status when they have your number saved and you have theirs. Either side
 * deleting the contact hides it. Blocks are applied separately by the caller.
 */
@Component
public class StatusAudience {
    private static final Duration TTL = Duration.ofSeconds(30);

    private static final String MUTUAL_CONTACTS = """
            select distinct author.id
            from users viewer
            join user_saved_contacts viewer_saved on viewer_saved.owner_id = viewer.id
            join users author on author.phone = viewer_saved.phone
            join user_saved_contacts author_saved
                 on author_saved.owner_id = author.id and author_saved.phone = viewer.phone
            where viewer.id = ? and author.deleted = b'0' and author.id <> viewer.id
            """;

    private final JdbcTemplate jdbc;
    private final Cache<Long, Set<Long>> authorsByViewer = Caffeine.newBuilder()
            .expireAfterWrite(TTL)
            .maximumSize(50_000)
            .build();

    public StatusAudience(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    /** Authors whose statuses {@code viewerId} is allowed to see. */
    public Set<Long> visibleAuthors(Long viewerId) {
        return authorsByViewer.get(viewerId, id -> Set.copyOf(jdbc.queryForList(MUTUAL_CONTACTS, Long.class, id)));
    }

    public boolean canSee(Long viewerId, Long authorId) {
        return viewerId.equals(authorId) || visibleAuthors(viewerId).contains(authorId);
    }
}
