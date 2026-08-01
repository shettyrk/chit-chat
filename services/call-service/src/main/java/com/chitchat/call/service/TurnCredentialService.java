package com.chitchat.call.service;

import com.chitchat.call.config.CallProperties;
import com.chitchat.call.dto.CallDtos;
import org.springframework.stereotype.Service;

import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Base64;
import java.util.List;

/**
 * Issues short-lived TURN credentials using coturn's REST API scheme.
 *
 * <p>coturn runs with {@code use-auth-secret} and a {@code static-auth-secret}
 * shared with this service. The username is {@code <expiryEpochSeconds>:<userId>}
 * and the password is the base64 HMAC-SHA1 of that username under the shared
 * secret. coturn recomputes the HMAC to verify, so no per-user password is ever
 * stored and a leaked credential expires on its own.
 *
 * @see <a href="https://datatracker.ietf.org/doc/html/draft-uberti-behave-turn-rest-00">TURN REST API</a>
 */
@Service
public class TurnCredentialService {
    private static final String HMAC_ALGORITHM = "HmacSHA1";

    private final CallProperties properties;

    public TurnCredentialService(CallProperties properties) {
        this.properties = properties;
    }

    /**
     * ICE servers for one user: the STUN servers always, plus TURN with fresh
     * credentials when a TURN secret is configured.
     */
    public CallDtos.IceServersView iceServersFor(Long userId) {
        CallProperties.Ice ice = properties.getIce();
        List<CallDtos.IceServer> servers = new ArrayList<>();

        if (!ice.getStunUrls().isEmpty()) {
            servers.add(CallDtos.IceServer.stun(ice.getStunUrls()));
        }

        Instant expiresAt = Instant.now().plus(ice.getCredentialTtl());

        if (!ice.getTurnUrls().isEmpty() && hasSecret()) {
            String username = expiresAt.getEpochSecond() + ":" + userId;
            servers.add(new CallDtos.IceServer(ice.getTurnUrls(), username, sign(username)));
        }

        return new CallDtos.IceServersView(servers, expiresAt);
    }

    /**
     * Whether relaying is actually available. Without it, calls between peers
     * on symmetric NAT will fail to connect.
     */
    public boolean isTurnConfigured() {
        return !properties.getIce().getTurnUrls().isEmpty() && hasSecret();
    }

    private boolean hasSecret() {
        String secret = properties.getIce().getTurnSecret();
        return secret != null && !secret.isBlank();
    }

    private String sign(String username) {
        try {
            Mac mac = Mac.getInstance(HMAC_ALGORITHM);
            mac.init(new SecretKeySpec(
                    properties.getIce().getTurnSecret().getBytes(StandardCharsets.UTF_8),
                    HMAC_ALGORITHM
            ));
            return Base64.getEncoder()
                    .encodeToString(mac.doFinal(username.getBytes(StandardCharsets.UTF_8)));
        } catch (Exception ex) {
            throw new IllegalStateException("Unable to sign TURN credential", ex);
        }
    }
}
