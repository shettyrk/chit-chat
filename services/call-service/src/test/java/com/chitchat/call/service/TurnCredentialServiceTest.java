package com.chitchat.call.service;

import com.chitchat.call.config.CallProperties;
import com.chitchat.call.dto.CallDtos;
import org.junit.jupiter.api.Test;

import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.Base64;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;

class TurnCredentialServiceTest {
    private static final String SECRET = "shared-with-coturn";

    private CallProperties propertiesWithTurn() {
        CallProperties properties = new CallProperties();
        properties.getIce().setStunUrls(List.of("stun:stun.example.com:3478"));
        properties.getIce().setTurnUrls(List.of("turn:turn.example.com:3478"));
        properties.getIce().setTurnSecret(SECRET);
        properties.getIce().setCredentialTtl(Duration.ofHours(2));
        return properties;
    }

    @Test
    void issuesCredentialsCoturnWillAccept() {
        CallDtos.IceServersView view = new TurnCredentialService(propertiesWithTurn()).iceServersFor(77L);

        CallDtos.IceServer turn = view.iceServers().stream()
                .filter(server -> server.urls().get(0).startsWith("turn:"))
                .findFirst()
                .orElseThrow();

        // coturn expects "<expiryEpochSeconds>:<userId>" and verifies the HMAC itself.
        assertThat(turn.username()).endsWith(":77");
        long expiry = Long.parseLong(turn.username().split(":")[0]);
        assertThat(expiry).isEqualTo(view.expiresAt().getEpochSecond());

        assertThat(turn.credential()).isEqualTo(expectedHmac(turn.username()));
    }

    @Test
    void issuesDistinctCredentialsPerUser() {
        TurnCredentialService service = new TurnCredentialService(propertiesWithTurn());
        assertThat(service.iceServersFor(1L).iceServers().get(1).username())
                .isNotEqualTo(service.iceServersFor(2L).iceServers().get(1).username());
    }

    @Test
    void alwaysReturnsStunEvenWithoutTurn() {
        CallProperties properties = new CallProperties();
        properties.getIce().setStunUrls(List.of("stun:stun.example.com:3478"));

        TurnCredentialService service = new TurnCredentialService(properties);
        CallDtos.IceServersView view = service.iceServersFor(1L);

        assertThat(view.iceServers()).hasSize(1);
        assertThat(view.iceServers().get(0).username()).isNull();
        assertThat(service.isTurnConfigured()).isFalse();
    }

    @Test
    void omitsTurnWhenTheSecretIsMissing() {
        CallProperties properties = new CallProperties();
        properties.getIce().setTurnUrls(List.of("turn:turn.example.com:3478"));
        // No secret: credentials would be unverifiable, so TURN must be withheld.
        TurnCredentialService service = new TurnCredentialService(properties);

        assertThat(service.isTurnConfigured()).isFalse();
        assertThat(service.iceServersFor(1L).iceServers())
                .noneMatch(server -> server.urls().get(0).startsWith("turn:"));
    }

    /** Independent implementation of the coturn REST-API scheme. */
    private String expectedHmac(String username) {
        try {
            Mac mac = Mac.getInstance("HmacSHA1");
            mac.init(new SecretKeySpec(SECRET.getBytes(StandardCharsets.UTF_8), "HmacSHA1"));
            return Base64.getEncoder().encodeToString(mac.doFinal(username.getBytes(StandardCharsets.UTF_8)));
        } catch (Exception ex) {
            throw new IllegalStateException(ex);
        }
    }
}
