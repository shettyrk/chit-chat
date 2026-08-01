package com.chitchat.user.api;

import com.chitchat.user.dto.UserDtos;
import com.chitchat.user.service.UserAccountService;
import jakarta.validation.Valid;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * Unauthenticated endpoints. api-gateway allows these through without a JWT.
 */
@RestController
@RequestMapping("/api/users")
public class AuthController {
    private final UserAccountService accounts;

    public AuthController(UserAccountService accounts) {
        this.accounts = accounts;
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
}
