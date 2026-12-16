package com.chitchat.message.status;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.Instant;
import java.util.Collection;
import java.util.List;

public interface StatusViewRepository extends JpaRepository<StatusViewEntity, Long> {

    List<StatusViewEntity> findByStatusIdOrderByViewedAtDesc(String statusId);

    @Query("select v.statusId from StatusViewEntity v where v.viewerId = :viewerId and v.statusId in :statusIds")
    List<String> viewedBy(@Param("viewerId") Long viewerId, @Param("statusIds") Collection<String> statusIds);

    @Query("""
            select v.statusId, count(v) from StatusViewEntity v
            where v.statusId in :statusIds group by v.statusId
            """)
    List<Object[]> countByStatus(@Param("statusIds") Collection<String> statusIds);

    /** Idempotent: a repeat view by the same person is a no-op. */
    @Modifying
    @Query(value = """
            insert ignore into status_views (status_id, viewer_id, viewed_at)
            values (:statusId, :viewerId, :viewedAt)
            """, nativeQuery = true)
    int recordView(
            @Param("statusId") String statusId,
            @Param("viewerId") Long viewerId,
            @Param("viewedAt") Instant viewedAt
    );
}
