package com.chitchat.user.push;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.Collection;
import java.util.List;
import java.util.Optional;

public interface PushTokenRepository extends JpaRepository<PushTokenEntity, Long> {
    Optional<PushTokenEntity> findByToken(String token);

    List<PushTokenEntity> findByUserIdIn(Collection<Long> userIds);

    @Modifying
    @Query("delete from PushTokenEntity t where t.token = :token")
    int deleteByToken(@Param("token") String token);

    @Modifying
    @Query("delete from PushTokenEntity t where t.token = :token and t.userId = :userId")
    int deleteByTokenAndUserId(@Param("token") String token, @Param("userId") Long userId);

    @Modifying
    @Query("delete from PushTokenEntity t where t.userId = :userId")
    int deleteByUserId(@Param("userId") Long userId);
}
