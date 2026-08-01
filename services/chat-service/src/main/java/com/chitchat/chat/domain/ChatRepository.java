package com.chitchat.chat.domain;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;

public interface ChatRepository extends JpaRepository<Chat, Long> {

    @Query("select distinct c from Chat c join c.memberIds m where m = :userId")
    List<Chat> findByMember(@Param("userId") Long userId);

    /**
     * Candidate private chats containing any of the given members. The caller
     * narrows this to an exact two-member match, since JPQL cannot express set
     * equality over an element collection.
     */
    @Query("select distinct c from Chat c join c.memberIds m where c.type = :type and m in :memberIds")
    List<Chat> findPrivateCandidates(@Param("type") ChatType type, @Param("memberIds") List<Long> memberIds);
}
