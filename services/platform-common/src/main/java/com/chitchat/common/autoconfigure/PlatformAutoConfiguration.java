package com.chitchat.common.autoconfigure;

import com.chitchat.common.chat.ChatMembership;
import com.chitchat.common.config.ChitChatProperties;
import com.chitchat.common.crypto.PayloadCipher;
import com.chitchat.common.json.JsonCodec;
import com.chitchat.common.messaging.JetStreamProvisioner;
import com.chitchat.common.security.JwtSupport;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.github.benmanes.caffeine.cache.Caffeine;
import io.jsonwebtoken.Jwts;
import io.nats.client.Connection;
import io.nats.client.Nats;
import io.nats.client.Options;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.AutoConfiguration;
import org.springframework.boot.autoconfigure.condition.ConditionalOnBean;
import org.springframework.boot.autoconfigure.condition.ConditionalOnClass;
import org.springframework.boot.autoconfigure.condition.ConditionalOnMissingBean;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.boot.autoconfigure.jackson.JacksonAutoConfiguration;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.jdbc.core.JdbcTemplate;

/**
 * Wires the shared platform beans into any service that puts
 * {@code platform-common} on its classpath.
 *
 * <p>Every section is conditional, so a service only gets what it actually has
 * the dependencies and configuration for. api-gateway, for instance, has no
 * NATS client or DataSource and therefore receives only {@link JwtSupport}.
 */
@AutoConfiguration(
        after = JacksonAutoConfiguration.class,
        afterName = "org.springframework.boot.autoconfigure.jdbc.JdbcTemplateAutoConfiguration"
)
@EnableConfigurationProperties(ChitChatProperties.class)
public class PlatformAutoConfiguration {

    @Bean
    @ConditionalOnMissingBean
    public JsonCodec jsonCodec(ObjectMapper objectMapper) {
        return new JsonCodec(objectMapper);
    }

    /**
     * A single long-lived NATS connection per service. The jnats client is
     * thread-safe and multiplexes subscriptions, so one connection is correct.
     */
    @Configuration(proxyBeanMethods = false)
    @ConditionalOnClass(Connection.class)
    @ConditionalOnProperty(prefix = "chitchat.nats", name = "url")
    public static class NatsConfiguration {

        @Bean(destroyMethod = "close")
        @ConditionalOnMissingBean
        public Connection natsConnection(
                ChitChatProperties properties,
                @Value("${spring.application.name:chit-chat}") String applicationName
        ) throws Exception {
            ChitChatProperties.Nats nats = properties.getNats();
            Options options = new Options.Builder()
                    .server(nats.getUrl())
                    .connectionName(applicationName)
                    .connectionTimeout(nats.getConnectionTimeout())
                    .reconnectWait(nats.getReconnectWait())
                    .maxReconnects(nats.getMaxReconnects())
                    // Buffer publishes while a reconnect is in flight instead of
                    // throwing, so a NATS blip does not fail user requests.
                    .reconnectBufferSize(8 * 1024 * 1024)
                    .build();
            return Nats.connect(options);
        }

        /**
         * Provisions the durable streams. Every service that talks to NATS runs
         * this; it is idempotent, so the first one to start wins.
         */
        @Bean
        @ConditionalOnMissingBean
        @ConditionalOnProperty(
                prefix = "chitchat.nats.jetstream", name = "enabled",
                havingValue = "true", matchIfMissing = true
        )
        public JetStreamProvisioner jetStreamProvisioner(Connection connection, ChitChatProperties properties) {
            ChitChatProperties.JetStream jetstream = properties.getNats().getJetstream();
            return new JetStreamProvisioner(
                    connection, jetstream.getRetention(), jetstream.getDuplicateWindow()
            );
        }
    }

    @Configuration(proxyBeanMethods = false)
    @ConditionalOnClass(Jwts.class)
    @ConditionalOnProperty(prefix = "chitchat.jwt", name = "secret")
    public static class JwtConfiguration {

        @Bean
        @ConditionalOnMissingBean
        public JwtSupport jwtSupport(ChitChatProperties properties) {
            return new JwtSupport(properties.getJwt().getSecret(), properties.getJwt().getTtl());
        }
    }

    @Configuration(proxyBeanMethods = false)
    @ConditionalOnProperty(prefix = "chitchat.crypto", name = "key")
    public static class CryptoConfiguration {

        @Bean
        @ConditionalOnMissingBean
        public PayloadCipher payloadCipher(ChitChatProperties properties) {
            return new PayloadCipher(properties.getCrypto().getKey());
        }
    }

    @Configuration(proxyBeanMethods = false)
    @ConditionalOnClass({JdbcTemplate.class, Caffeine.class})
    public static class ChatMembershipConfiguration {

        @Bean
        @ConditionalOnBean(JdbcTemplate.class)
        @ConditionalOnMissingBean
        public ChatMembership chatMembership(JdbcTemplate jdbcTemplate) {
            return new ChatMembership(jdbcTemplate);
        }
    }
}
