package com.chitchat.message.status;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.Instant;
import java.util.Collection;
import java.util.List;

public interface StatusRepository extends JpaRepository<StatusEntity, String> {

    @Query("""
            select s from StatusEntity s
            where s.authorId in :authorIds and s.deletedAt is null and s.expiresAt > :now
            order by s.createdAt asc
            """)
    List<StatusEntity> findLive(@Param("authorIds") Collection<Long> authorIds, @Param("now") Instant now);

    @Modifying
    @Query("delete from StatusEntity s where s.expiresAt < :cutoff")
    int deleteExpiredBefore(@Param("cutoff") Instant cutoff);
}
