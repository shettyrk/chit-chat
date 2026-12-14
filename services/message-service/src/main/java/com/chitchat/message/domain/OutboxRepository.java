package com.chitchat.message.domain;

import jakarta.persistence.LockModeType;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.jpa.repository.QueryHints;
import org.springframework.data.repository.query.Param;

import jakarta.persistence.QueryHint;

import java.time.Instant;
import java.util.List;

public interface OutboxRepository extends JpaRepository<OutboxEntry, Long> {

    /**
     * Claims the next batch of unpublished events.
     *
     * <p>{@code SKIP LOCKED} is what makes this safe to run on every instance at
     * once: each relay takes rows nobody else holds instead of blocking on them,
     * so adding instances adds throughput rather than contention. Hibernate 6
     * maps the lock timeout {@code -2} onto {@code SKIP LOCKED}.
     *
     * <p>Consequence worth knowing: with several instances draining
     * concurrently, batches can reach NATS slightly out of id order. Clients
     * order a chat by {@code createdAt} and reconcile by message id, so this is
     * not observable in the timeline.
     */
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @QueryHints(@QueryHint(name = "jakarta.persistence.lock.timeout", value = "-2"))
    @Query("select e from OutboxEntry e where e.publishedAt is null order by e.id")
    List<OutboxEntry> claimPending(Pageable pageable);

    /** Housekeeping: published rows are kept briefly for debugging, then dropped. */
    @Modifying
    @Query("delete from OutboxEntry e where e.publishedAt is not null and e.publishedAt < :cutoff")
    int deletePublishedBefore(@Param("cutoff") Instant cutoff);

    long countByPublishedAtIsNull();
}
