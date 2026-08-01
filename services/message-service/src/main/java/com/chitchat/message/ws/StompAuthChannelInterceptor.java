package com.chitchat.message.ws;

import com.chitchat.common.chat.ChatMembership;
import com.chitchat.common.messaging.Destinations;
import com.chitchat.common.security.JwtSupport;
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

import java.security.Principal;
import java.util.Map;

/**
 * Authenticates STOMP CONNECT and authorizes every SUBSCRIBE.
 *
 * <p>Destinations are deny-by-default: a destination that is not explicitly
 * matched below is rejected, so adding a new topic requires deciding who may
 * read it.
 */
@Component
public class StompAuthChannelInterceptor implements ChannelInterceptor {
    private static final String SESSION_USER_ID = "userId";

    private final JwtSupport jwt;
    private final ChatMembership membership;
    private final JdbcTemplate jdbc;

    public StompAuthChannelInterceptor(JwtSupport jwt, ChatMembership membership, JdbcTemplate jdbc) {
        this.jwt = jwt;
        this.membership = membership;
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
        String userId = JwtSupport.bearerToken(authorization)
                .flatMap(jwt::subject)
                .orElseThrow(() -> new MessageDeliveryException("STOMP authentication required"));

        accessor.setUser(new StompUser(userId));
        Map<String, Object> sessionAttributes = accessor.getSessionAttributes();
        if (sessionAttributes != null) {
            sessionAttributes.put(SESSION_USER_ID, userId);
        }
    }

    private void authorizeSubscription(StompHeaderAccessor accessor) {
        String userId = currentUserId(accessor);
        String destination = accessor.getDestination();
        if (userId == null || destination == null) {
            throw new MessageDeliveryException("Authenticated subscription required");
        }

        if (destination.equals(Destinations.PRESENCE)) {
            return;
        }
        if (destination.startsWith(Destinations.MESSAGES_PREFIX)) {
            requireSelf(destination.substring(Destinations.MESSAGES_PREFIX.length()), userId);
            return;
        }
        if (destination.startsWith(Destinations.CALLS_PREFIX)) {
            requireSelf(destination.substring(Destinations.CALLS_PREFIX.length()), userId);
            return;
        }
        if (destination.startsWith(Destinations.TYPING_PREFIX)) {
            requireChatMember(destination.substring(Destinations.TYPING_PREFIX.length()), userId);
            return;
        }
        if (destination.startsWith(Destinations.READ_PREFIX)) {
            requireChatMember(destination.substring(Destinations.READ_PREFIX.length()), userId);
            return;
        }
        if (destination.startsWith(Destinations.CALL_STATE_PREFIX)) {
            requireCallParticipant(destination.substring(Destinations.CALL_STATE_PREFIX.length()), userId);
            return;
        }

        throw new MessageDeliveryException("Subscription destination is not allowed");
    }

    private void requireSelf(String destinationUserId, String userId) {
        if (!destinationUserId.equals(userId)) {
            throw new MessageDeliveryException("Cannot subscribe to another user's channel");
        }
    }

    private void requireChatMember(String rawChatId, String rawUserId) {
        try {
            if (membership.isMember(Long.valueOf(rawChatId), Long.valueOf(rawUserId))) {
                return;
            }
        } catch (NumberFormatException ex) {
            throw new MessageDeliveryException("Invalid chat subscription");
        }
        throw new MessageDeliveryException("Chat membership required");
    }

    /**
     * Call state is readable by anyone invited to that call. Reads the table
     * call-service owns; a stale read only ever denies, never grants, because
     * participants are inserted before the invite is published.
     */
    private void requireCallParticipant(String callId, String rawUserId) {
        try {
            Integer count = jdbc.queryForObject(
                    "select count(*) from call_participants where call_id = ? and user_id = ?",
                    Integer.class,
                    callId,
                    Long.valueOf(rawUserId)
            );
            if (count != null && count > 0) {
                return;
            }
        } catch (NumberFormatException ex) {
            throw new MessageDeliveryException("Invalid call subscription");
        }
        throw new MessageDeliveryException("Call participation required");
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
