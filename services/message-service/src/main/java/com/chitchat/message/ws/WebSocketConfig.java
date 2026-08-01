package com.chitchat.message.ws;

import com.chitchat.common.config.ChitChatProperties;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.messaging.simp.config.ChannelRegistration;
import org.springframework.messaging.simp.config.MessageBrokerRegistry;
import org.springframework.scheduling.concurrent.ThreadPoolTaskScheduler;
import org.springframework.web.socket.config.annotation.EnableWebSocketMessageBroker;
import org.springframework.web.socket.config.annotation.StompEndpointRegistry;
import org.springframework.web.socket.config.annotation.WebSocketMessageBrokerConfigurer;
import org.springframework.web.socket.config.annotation.WebSocketTransportRegistration;

/**
 * The single STOMP endpoint every client connects to.
 *
 * <p>It carries messages, read receipts, typing, presence <em>and</em> WebRTC
 * call signaling. Call signaling is produced by call-service and reaches this
 * process over NATS, which keeps clients on one socket instead of two.
 */
@Configuration
@EnableWebSocketMessageBroker
public class WebSocketConfig implements WebSocketMessageBrokerConfigurer {
    /**
     * SDP offers carry the full media description and are the largest frames on
     * this socket; 256 KB leaves generous headroom.
     */
    private static final int MAX_MESSAGE_SIZE = 256 * 1024;
    private static final int SEND_BUFFER_SIZE = 1024 * 1024;
    private static final long SEND_TIMEOUT_MS = 20_000;

    private final String[] allowedOriginPatterns;
    private final StompAuthChannelInterceptor authChannelInterceptor;

    public WebSocketConfig(ChitChatProperties properties, StompAuthChannelInterceptor authChannelInterceptor) {
        this.allowedOriginPatterns = properties.getWebsocket().getAllowedOriginPatterns().toArray(String[]::new);
        this.authChannelInterceptor = authChannelInterceptor;
    }

    @Override
    public void configureMessageBroker(MessageBrokerRegistry registry) {
        registry.enableSimpleBroker("/topic")
                // Detect half-open connections; without heartbeats a dropped
                // mobile connection lingers until the TCP timeout.
                .setHeartbeatValue(new long[]{10_000, 10_000})
                .setTaskScheduler(heartbeatScheduler());
        registry.setApplicationDestinationPrefixes("/app");
    }

    @Override
    public void registerStompEndpoints(StompEndpointRegistry registry) {
        // Native WebSocket first; browsers use this and skip the SockJS handshake.
        registry.addEndpoint("/ws").setAllowedOriginPatterns(allowedOriginPatterns);
        // SockJS fallback for networks that block WebSocket upgrades.
        registry.addEndpoint("/ws").setAllowedOriginPatterns(allowedOriginPatterns).withSockJS();
    }

    @Override
    public void configureWebSocketTransport(WebSocketTransportRegistration registration) {
        registration.setMessageSizeLimit(MAX_MESSAGE_SIZE)
                .setSendBufferSizeLimit(SEND_BUFFER_SIZE)
                .setSendTimeLimit((int) SEND_TIMEOUT_MS);
    }

    @Override
    public void configureClientInboundChannel(ChannelRegistration registration) {
        registration.interceptors(authChannelInterceptor);
    }

    @Bean
    public ThreadPoolTaskScheduler heartbeatScheduler() {
        ThreadPoolTaskScheduler scheduler = new ThreadPoolTaskScheduler();
        scheduler.setPoolSize(1);
        scheduler.setThreadNamePrefix("stomp-heartbeat-");
        return scheduler;
    }
}
