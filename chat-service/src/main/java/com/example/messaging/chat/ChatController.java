package com.example.messaging.chat;

import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

import java.util.HashSet;
import java.util.List;
import java.util.Set;

@RestController
@RequestMapping("/api/chats")
public class ChatController {
    private final ChatRepository chats;

    public ChatController(ChatRepository chats) {
        this.chats = chats;
    }

    @PostMapping
    public Chat create(@RequestHeader("X-User-Id") Long currentUserId, @RequestBody ChatRequest request) {
        if (request.type() == null) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Chat type is required");
        }
        Set<Long> memberIds = new HashSet<>(request.memberIds() == null ? Set.of() : request.memberIds());
        memberIds.add(currentUserId);
        if (request.type() == ChatType.PRIVATE && memberIds.size() == 2) {
            return chats.findPrivateCandidates(ChatType.PRIVATE, memberIds.stream().toList()).stream()
                    .filter(chat -> chat.getMemberIds().equals(memberIds))
                    .findFirst()
                    .orElseGet(() -> save(request, memberIds));
        }
        if (request.type() == ChatType.PRIVATE) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Private chats require exactly two members");
        }
        return save(request, memberIds);
    }

    private Chat save(ChatRequest request, Set<Long> memberIds) {
        Chat chat = new Chat();
        chat.setType(request.type());
        chat.setName(request.name());
        chat.setMemberIds(memberIds);
        return chats.save(chat);
    }

    @GetMapping("/{id}")
    public Chat get(@RequestHeader("X-User-Id") Long currentUserId, @PathVariable("id") Long id) {
        Chat chat = chats.findById(id).orElseThrow();
        requireMember(chat, currentUserId);
        return chat;
    }

    @GetMapping("/users/{userId}")
    public List<Chat> byUser(@RequestHeader("X-User-Id") Long currentUserId, @PathVariable("userId") Long userId) {
        if (!currentUserId.equals(userId)) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Cannot list another user's chats");
        }
        return chats.findByMember(userId);
    }

    @PostMapping("/{id}/members/{userId}")
    public Chat addMember(
            @RequestHeader("X-User-Id") Long currentUserId,
            @PathVariable("id") Long id,
            @PathVariable("userId") Long userId
    ) {
        Chat chat = chats.findById(id).orElseThrow();
        requireMember(chat, currentUserId);
        chat.getMemberIds().add(userId);
        return chats.save(chat);
    }

    private void requireMember(Chat chat, Long userId) {
        if (userId == null || !chat.getMemberIds().contains(userId)) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Chat membership required");
        }
    }
}

record ChatRequest(ChatType type, String name, Set<Long> memberIds) {}
