package com.example.messaging.message;

import io.jsonwebtoken.Jwts;
import io.jsonwebtoken.security.Keys;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpHeaders;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.messaging.Message;
import org.springframework.messaging.MessageChannel;
import org.springframework.messaging.MessageDeliveryException;
import org.springframework.messaging.simp.stomp.StompCommand;
import org.springframework.messaging.simp.stomp.StompHeaderAccessor;
import org.springframework.messaging.support.ChannelInterceptor;
import org.springframework.messaging.support.MessageHeaderAccessor;
import org.springframework.stereotype.Component;

import javax.crypto.SecretKey;
import java.nio.charset.StandardCharsets;
import java.security.Principal;
import java.util.Map;

@Component
public class StompAuthChannelInterceptor implements ChannelInterceptor {
    private static final String SESSION_USER_ID = "userId";

    private final SecretKey key;
    private final JdbcTemplate jdbc;

    public StompAuthChannelInterceptor(@Value("${app.jwt-secret}") String secret, JdbcTemplate jdbc) {
        this.key = Keys.hmacShaKeyFor(secret.getBytes(StandardCharsets.UTF_8));
        this.jdbc = jdbc;
    }

    @Override
    public Message<?> preSend(Message<?> message, MessageChannel channel) {
        StompHeaderAccessor accessor = MessageHeaderAccessor.getAccessor(message, StompHeaderAccessor.class);
        if (accessor == null || accessor.getCommand() == null) {
            return message;
        }

        if (accessor.getCommand() == StompCommand.CONNECT) {
            authenticate(accessor);
        } else if (accessor.getCommand() == StompCommand.SUBSCRIBE) {
            authorizeSubscription(accessor);
        }

        return message;
    }

    private void authenticate(StompHeaderAccessor accessor) {
        String authorization = firstHeader(accessor, HttpHeaders.AUTHORIZATION);
        if (authorization == null) {
            authorization = firstHeader(accessor, "authorization");
        }
        if (authorization == null || !authorization.startsWith("Bearer ")) {
            throw new MessageDeliveryException("STOMP authentication required");
        }

        try {
            String token = authorization.substring(7);
            String userId = Jwts.parser().verifyWith(key).build().parseSignedClaims(token).getPayload().getSubject();
            accessor.setUser(new StompUser(userId));
            Map<String, Object> sessionAttributes = accessor.getSessionAttributes();
            if (sessionAttributes != null) {
                sessionAttributes.put(SESSION_USER_ID, userId);
            }
        } catch (Exception ex) {
            throw new MessageDeliveryException("Invalid STOMP token");
        }
    }

    private void authorizeSubscription(StompHeaderAccessor accessor) {
        String userId = currentUserId(accessor);
        String destination = accessor.getDestination();
        if (userId == null || destination == null) {
            throw new MessageDeliveryException("Authenticated subscription required");
        }

        if (destination.equals("/topic/presence")) {
            return;
        }
        if (destination.startsWith("/topic/messages/")) {
            String destinationUserId = destination.substring("/topic/messages/".length());
            if (destinationUserId.equals(userId)) {
                return;
            }
            throw new MessageDeliveryException("Cannot subscribe to another user's messages");
        }
        if (destination.startsWith("/topic/typing/")) {
            requireChatMember(destination.substring("/topic/typing/".length()), userId);
            return;
        }
        if (destination.startsWith("/topic/read/")) {
            requireChatMember(destination.substring("/topic/read/".length()), userId);
            return;
        }

        throw new MessageDeliveryException("Subscription destination is not allowed");
    }

    private String currentUserId(StompHeaderAccessor accessor) {
        Principal user = accessor.getUser();
        if (user != null) {
            return user.getName();
        }
        Map<String, Object> sessionAttributes = accessor.getSessionAttributes();
        Object sessionUserId = sessionAttributes == null ? null : sessionAttributes.get(SESSION_USER_ID);
        return sessionUserId == null ? null : sessionUserId.toString();
    }

    private void requireChatMember(String rawChatId, String rawUserId) {
        try {
            Long chatId = Long.valueOf(rawChatId);
            Long userId = Long.valueOf(rawUserId);
            Integer count = jdbc.queryForObject(
                    "select count(*) from chat_members where chat_id = ? and user_id = ?",
                    Integer.class,
                    chatId,
                    userId
            );
            if (count != null && count > 0) {
                return;
            }
        } catch (NumberFormatException ex) {
            throw new MessageDeliveryException("Invalid chat subscription");
        }
        throw new MessageDeliveryException("Chat membership required");
    }

    private String firstHeader(StompHeaderAccessor accessor, String name) {
        String value = accessor.getFirstNativeHeader(name);
        return value == null || value.isBlank() ? null : value;
    }

    private record StompUser(String name) implements Principal {
        @Override
        public String getName() {
            return name;
        }
    }
}
