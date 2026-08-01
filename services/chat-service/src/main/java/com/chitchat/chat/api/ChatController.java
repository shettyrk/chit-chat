package com.chitchat.chat.api;

import com.chitchat.chat.dto.ChatDtos;
import com.chitchat.chat.service.ChatService;
import jakarta.validation.Valid;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

@RestController
@RequestMapping("/api/chats")
public class ChatController {
    private final ChatService chats;

    public ChatController(ChatService chats) {
        this.chats = chats;
    }

    @PostMapping
    public ChatDtos.ChatView create(
            @RequestHeader("X-User-Id") Long currentUserId,
            @Valid @RequestBody ChatDtos.CreateChatRequest request
    ) {
        return chats.create(currentUserId, request);
    }

    @GetMapping("/{id}")
    public ChatDtos.ChatView get(
            @RequestHeader("X-User-Id") Long currentUserId,
            @PathVariable("id") Long id
    ) {
        return chats.get(currentUserId, id);
    }

    @GetMapping("/users/{userId}")
    public List<ChatDtos.ChatView> byUser(
            @RequestHeader("X-User-Id") Long currentUserId,
            @PathVariable("userId") Long userId
    ) {
        return chats.byUser(currentUserId, userId);
    }

    @GetMapping("/{id}/members")
    public ChatDtos.ChatMembersView members(
            @RequestHeader("X-User-Id") Long currentUserId,
            @PathVariable("id") Long id
    ) {
        return chats.members(currentUserId, id);
    }

    @PostMapping("/{id}/members/{userId}")
    public ChatDtos.ChatView addMember(
            @RequestHeader("X-User-Id") Long currentUserId,
            @PathVariable("id") Long id,
            @PathVariable("userId") Long userId
    ) {
        return chats.addMember(currentUserId, id, userId);
    }

    @DeleteMapping("/{id}/members/{userId}")
    public ChatDtos.ChatView removeMember(
            @RequestHeader("X-User-Id") Long currentUserId,
            @PathVariable("id") Long id,
            @PathVariable("userId") Long userId
    ) {
        return chats.removeMember(currentUserId, id, userId);
    }

    @PostMapping("/{id}/admins/{userId}")
    public ChatDtos.ChatView promoteAdmin(
            @RequestHeader("X-User-Id") Long currentUserId,
            @PathVariable("id") Long id,
            @PathVariable("userId") Long userId
    ) {
        return chats.promoteAdmin(currentUserId, id, userId);
    }

    @DeleteMapping("/{id}/admins/{userId}")
    public ChatDtos.ChatView demoteAdmin(
            @RequestHeader("X-User-Id") Long currentUserId,
            @PathVariable("id") Long id,
            @PathVariable("userId") Long userId
    ) {
        return chats.demoteAdmin(currentUserId, id, userId);
    }
}
