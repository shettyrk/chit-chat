package com.chitchat.user.api;

import com.chitchat.common.security.JwtSupport;
import com.chitchat.user.dto.UserDtos;
import com.chitchat.user.service.TokenService;
import com.chitchat.user.service.UserAccountService;
import jakarta.validation.Valid;
import org.springframework.http.HttpHeaders;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.Map;

/**
 * Session endpoints.
 *
 * <p>All of these are public at api-gateway. Refresh and logout are public
 * because both have to work with an access token that has already expired,
 * which is precisely when a client needs them; each authenticates on the
 * refresh token it carries rather than on a bearer token.
 */
@RestController
@RequestMapping("/api/users")
public class AuthController {
    private final UserAccountService accounts;
    private final TokenService tokens;

    public AuthController(UserAccountService accounts, TokenService tokens) {
        this.accounts = accounts;
        this.tokens = tokens;
    }

    @PostMapping("/otp/start")
    public UserDtos.OtpStartView startOtp(@Valid @RequestBody UserDtos.OtpStartRequest request) {
        return accounts.startOtp(request.phone());
    }

    @PostMapping("/otp/verify")
    public UserDtos.SessionView verifyOtp(@Valid @RequestBody UserDtos.OtpVerifyRequest request) {
        return accounts.verifyOtp(request);
    }

    @PostMapping("/register")
    public UserDtos.UserView register(@Valid @RequestBody UserDtos.RegisterRequest request) {
        return accounts.register(request);
    }

    @PostMapping("/login")
    public UserDtos.SessionView login(@Valid @RequestBody UserDtos.LoginRequest request) {
        return accounts.login(request);
    }

    /**
     * Exchanges a refresh token for a new access/refresh pair. The presented
     * refresh token is invalidated, so each one works exactly once.
     */
    @PostMapping("/token/refresh")
    public UserDtos.SessionView refresh(@Valid @RequestBody UserDtos.RefreshRequest request) {
        return tokens.refresh(request.refreshToken());
    }

    /**
     * Ends the caller's session. The access token is read from the header
     * rather than the body so it is denylisted for its remaining life, not just
     * dropped by the client.
     */
    @PostMapping("/logout")
    public Map<String, Object> logout(
            @RequestHeader(value = HttpHeaders.AUTHORIZATION, required = false) String authorization,
            @RequestBody(required = false) UserDtos.LogoutRequest request
    ) {
        tokens.logout(
                JwtSupport.bearerToken(authorization).orElse(null),
                request == null ? null : request.refreshToken()
        );
        return Map.of("loggedOut", true);
    }
}
