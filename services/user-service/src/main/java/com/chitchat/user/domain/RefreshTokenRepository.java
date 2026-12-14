package com.chitchat.user.domain;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.Instant;
import java.util.Optional;

public interface RefreshTokenRepository extends JpaRepository<RefreshTokenEntity, Long> {

    Optional<RefreshTokenEntity> findByTokenHash(String tokenHash);

    /**
     * Kills every live token descended from the same original login.
     *
     * <p>Used when a already-rotated token is presented again: either it was
     * stolen and replayed, or the legitimate client raced itself. Neither case
     * can be distinguished from the other, so the safe response is to end the
     * whole chain and make the user sign in again.
     */
    @Modifying
    @Query("""
            update RefreshTokenEntity t
               set t.revokedAt = :now
             where t.familyId = :familyId
               and t.revokedAt is null
            """)
    int revokeFamily(@Param("familyId") String familyId, @Param("now") Instant now);

    /** Ends every session for one user — logout everywhere, or account deletion. */
    @Modifying
    @Query("""
            update RefreshTokenEntity t
               set t.revokedAt = :now
             where t.userId = :userId
               and t.revokedAt is null
            """)
    int revokeAllForUser(@Param("userId") Long userId, @Param("now") Instant now);

    /**
     * Housekeeping. An expired row is no longer needed for reuse detection,
     * because the token it describes would be rejected on expiry anyway.
     */
    @Modifying
    @Query("delete from RefreshTokenEntity t where t.expiresAt < :cutoff")
    int deleteExpiredBefore(@Param("cutoff") Instant cutoff);
}
