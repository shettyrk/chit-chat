package com.example.messaging.user;

import io.jsonwebtoken.Jwts;
import io.jsonwebtoken.security.Keys;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

import javax.crypto.SecretKey;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.Date;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;

@RestController
@RequestMapping("/api/users")
public class UserController {
    private final UserRepository users;
    private final UserReportRepository reports;
    private final PasswordEncoder passwordEncoder;
    private final PhoneNumberNormalizer phoneNumbers;
    private final OtpService otpService;
    private final SecretKey key;

    public UserController(
            UserRepository users,
            UserReportRepository reports,
            PasswordEncoder passwordEncoder,
            PhoneNumberNormalizer phoneNumbers,
            OtpService otpService,
            @Value("${app.jwt-secret}") String secret
    ) {
        this.users = users;
        this.reports = reports;
        this.passwordEncoder = passwordEncoder;
        this.phoneNumbers = phoneNumbers;
        this.otpService = otpService;
        this.key = Keys.hmacShaKeyFor(secret.getBytes(StandardCharsets.UTF_8));
    }

    @PostMapping("/otp/start")
    public OtpStartView startOtp(@RequestBody OtpStartRequest request) {
        String phone = normalizePhone(request.phone());
        OtpStartResult result = otpService.start(phone);
        return new OtpStartView(phone, result.expiresInSeconds(), result.devCode());
    }

    @PostMapping("/otp/verify")
    public ResponseEntity<?> verifyOtp(@RequestBody OtpVerifyRequest request) {
        String phone = normalizePhone(request.phone());
        otpService.verify(phone, request.code());

        User user = findByNormalizedOrRawPhone(request.phone(), phone)
                .filter(candidate -> !candidate.isDeleted())
                .orElseGet(() -> {
            User created = new User();
            created.setPhone(phone);
            created.setName(displayName(request.name(), phone));
            created.setPhoneVerified(true);
            return users.save(created);
        });

        boolean changed = false;
        if (!phone.equals(user.getPhone())) {
            user.setPhone(phone);
            changed = true;
        }
        if (!user.isPhoneVerified()) {
            user.setPhoneVerified(true);
            changed = true;
        }
        if (request.name() != null && !request.name().isBlank() && !request.name().trim().equals(user.getName())) {
            user.setName(request.name().trim());
            changed = true;
        }
        if (changed) {
            user = users.save(user);
        }

        return ResponseEntity.ok(sessionPayload(user));
    }

    @PostMapping("/register")
    public UserView register(@RequestBody RegisterRequest request) {
        String phone = normalizePhone(request.phone());
        if (request.password() == null || request.password().isBlank()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Password is required");
        }
        if (users.findByPhone(phone).filter(candidate -> !candidate.isDeleted()).isPresent()) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Phone is already registered");
        }

        User user = new User();
        user.setName(displayName(request.name(), phone));
        user.setPhone(phone);
        user.setPasswordHash(passwordEncoder.encode(request.password()));
        return UserView.from(users.save(user));
    }

    @PostMapping("/login")
    public ResponseEntity<?> login(@RequestBody LoginRequest request) {
        String phone = normalizePhone(request.phone());
        Optional<User> user = findByNormalizedOrRawPhone(request.phone(), phone)
                .filter(candidate -> !candidate.isDeleted())
                .filter(candidate -> candidate.getPasswordHash() != null && passwordEncoder.matches(request.password(), candidate.getPasswordHash()));
        if (user.isEmpty()) {
            return ResponseEntity.status(401).body(Map.of("error", "Invalid credentials"));
        }
        return ResponseEntity.ok(sessionPayload(user.get()));
    }

    @PostMapping("/contacts/lookup")
    public List<UserView> lookupContacts(
            @RequestHeader("X-User-Id") Long currentUserId,
            @RequestBody ContactLookupRequest request
    ) {
        if (request.phones() == null || request.phones().isEmpty()) return List.of();

        Set<String> phones = new LinkedHashSet<>();
        for (String phone : request.phones()) {
            tryNormalizePhone(phone).ifPresent(phones::add);
        }
        if (phones.isEmpty()) return List.of();

        return users.findByPhoneIn(phones).stream()
                .filter(user -> currentUserId == null || !user.getId().equals(currentUserId))
                .filter(user -> !user.isDeleted())
                .map(UserView::from)
                .toList();
    }

    @GetMapping
    public List<UserView> list(@RequestHeader("X-User-Id") Long currentUserId) {
        User owner = users.findById(currentUserId).orElseThrow();
        return visibleContactsFor(owner);
    }

    @GetMapping("/contacts")
    public List<UserView> contacts(@RequestHeader("X-User-Id") Long currentUserId) {
        User owner = users.findById(currentUserId).orElseThrow();
        return visibleContactsFor(owner);
    }

    @PostMapping("/contacts")
    public ContactSaveView saveContact(
            @RequestHeader("X-User-Id") Long currentUserId,
            @RequestBody SaveContactRequest request
    ) {
        String phone = normalizePhone(request.phone());
        User owner = users.findById(currentUserId).orElseThrow();
        if (phone.equals(owner.getPhone())) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Cannot save your own number as a contact");
        }
        owner.getSavedContactPhones().add(phone);
        users.save(owner);
        UserView contact = users.findByPhone(phone)
                .filter(user -> !user.isDeleted())
                .filter(user -> !user.getId().equals(currentUserId))
                .map(UserView::from)
                .orElse(null);
        return new ContactSaveView(phone, contact);
    }

    @DeleteMapping("/contacts")
    public Map<String, Object> deleteContact(
            @RequestHeader("X-User-Id") Long currentUserId,
            @RequestParam("phone") String rawPhone
    ) {
        String phone = normalizePhone(rawPhone);
        User owner = users.findById(currentUserId).orElseThrow();
        boolean removed = owner.getSavedContactPhones().remove(phone);
        if (removed) users.save(owner);
        return Map.of("phone", phone, "removed", removed);
    }

    @GetMapping("/{id}")
    public UserView get(@RequestHeader("X-User-Id") Long currentUserId, @PathVariable("id") Long id) {
        User target = users.findById(id).orElseThrow();
        requireVisibleProfile(currentUserId, target);
        return UserView.from(target);
    }

    @PatchMapping("/{id}/profile")
    public UserView profile(
            @RequestHeader("X-User-Id") Long currentUserId,
            @PathVariable("id") Long id,
            @RequestBody ProfileRequest request
    ) {
        requireSelf(currentUserId, id);
        User user = users.findById(id).orElseThrow();
        if (request.name() != null && !request.name().isBlank()) {
            user.setName(request.name().trim());
        }
        if (request.about() != null) {
            user.setAbout(request.about().isBlank() ? "Hey there! I am using Chit Chat." : request.about().trim());
        }
        if (request.avatarUrl() != null) {
            user.setAvatarUrl(request.avatarUrl().isBlank() ? null : request.avatarUrl().trim());
        }
        return UserView.from(users.save(user));
    }

    @GetMapping("/blocks")
    public Set<Long> blocks(@RequestHeader("X-User-Id") Long currentUserId) {
        return Set.copyOf(users.findById(currentUserId).orElseThrow().getBlockedUserIds());
    }

    @PostMapping("/blocks/{userId}")
    public Set<Long> block(
            @RequestHeader("X-User-Id") Long currentUserId,
            @PathVariable("userId") Long userId
    ) {
        if (currentUserId.equals(userId)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Cannot block yourself");
        }
        if (!users.existsById(userId)) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "User not found");
        }
        User owner = users.findById(currentUserId).orElseThrow();
        owner.getBlockedUserIds().add(userId);
        return Set.copyOf(users.save(owner).getBlockedUserIds());
    }

    @DeleteMapping("/blocks/{userId}")
    public Set<Long> unblock(
            @RequestHeader("X-User-Id") Long currentUserId,
            @PathVariable("userId") Long userId
    ) {
        User owner = users.findById(currentUserId).orElseThrow();
        owner.getBlockedUserIds().remove(userId);
        return Set.copyOf(users.save(owner).getBlockedUserIds());
    }

    @PostMapping("/reports")
    public Map<String, Object> report(
            @RequestHeader("X-User-Id") Long currentUserId,
            @RequestBody ReportRequest request
    ) {
        if (request.reportedUserId() == null || currentUserId.equals(request.reportedUserId())) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Reported user is required");
        }
        if (!users.existsById(request.reportedUserId())) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "User not found");
        }
        UserReport report = new UserReport();
        report.setReporterId(currentUserId);
        report.setReportedUserId(request.reportedUserId());
        report.setChatId(request.chatId());
        report.setReason(request.reason() == null || request.reason().isBlank() ? "No reason provided" : request.reason().trim());
        UserReport saved = reports.save(report);
        return Map.of("id", saved.getId(), "status", "received");
    }

    @DeleteMapping("/me")
    public Map<String, Object> deleteAccount(@RequestHeader("X-User-Id") Long currentUserId) {
        User user = users.findById(currentUserId).orElseThrow();
        user.setDeleted(true);
        user.setName("Deleted user");
        user.setPhone("deleted:" + currentUserId);
        user.setPasswordHash(null);
        user.setStatus("OFFLINE");
        user.setAvatarUrl(null);
        user.setAbout("This account was deleted.");
        user.setPhoneVerified(false);
        user.getSavedContactPhones().clear();
        user.getBlockedUserIds().clear();
        users.save(user);
        return Map.of("deleted", true);
    }

    @PatchMapping("/{id}/status")
    public UserView status(
            @RequestHeader("X-User-Id") Long currentUserId,
            @PathVariable("id") Long id,
            @RequestBody Map<String, String> body
    ) {
        requireSelf(currentUserId, id);
        User user = users.findById(id).orElseThrow();
        user.setStatus(body.getOrDefault("status", "OFFLINE"));
        return UserView.from(users.save(user));
    }

    private Map<String, Object> sessionPayload(User user) {
        String token = Jwts.builder()
                .subject(user.getId().toString())
                .claim("phone", user.getPhone())
                .issuedAt(Date.from(Instant.now()))
                .expiration(Date.from(Instant.now().plusSeconds(86400)))
                .signWith(key)
                .compact();
        return Map.of("token", token, "user", UserView.from(user));
    }

    private String normalizePhone(String phone) {
        try {
            return phoneNumbers.normalize(phone);
        } catch (IllegalArgumentException ex) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, ex.getMessage());
        }
    }

    private Optional<String> tryNormalizePhone(String phone) {
        try {
            return Optional.of(phoneNumbers.normalize(phone));
        } catch (IllegalArgumentException ex) {
            return Optional.empty();
        }
    }

    private Optional<User> findByNormalizedOrRawPhone(String rawPhone, String normalizedPhone) {
        Optional<User> normalized = users.findByPhone(normalizedPhone);
        if (normalized.isPresent()) return normalized;

        String raw = rawPhone == null ? "" : rawPhone.trim();
        if (!raw.isBlank() && !raw.equals(normalizedPhone)) {
            return users.findByPhone(raw);
        }
        return Optional.empty();
    }

    private void requireSelf(Long currentUserId, Long targetUserId) {
        if (currentUserId == null || !currentUserId.equals(targetUserId)) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Cannot modify another user");
        }
    }

    private void requireVisibleProfile(Long currentUserId, User target) {
        if (currentUserId == null || target.isDeleted()) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "User not found");
        }
        if (currentUserId.equals(target.getId())) return;
        User owner = users.findById(currentUserId).orElseThrow();
        if (!owner.getSavedContactPhones().contains(target.getPhone())) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Save this user's phone number to view their profile");
        }
    }

    private List<UserView> visibleContactsFor(User owner) {
        if (owner.getSavedContactPhones().isEmpty()) return List.of();
        return users.findByPhoneIn(owner.getSavedContactPhones()).stream()
                .filter(user -> !user.isDeleted())
                .filter(user -> !user.getId().equals(owner.getId()))
                .map(UserView::from)
                .toList();
    }

    private String displayName(String name, String phone) {
        if (name != null && !name.isBlank()) return name.trim();
        return "User " + phone.substring(Math.max(0, phone.length() - 4));
    }
}

record OtpStartRequest(String phone) {}
record OtpVerifyRequest(String phone, String code, String name) {}
record OtpStartView(String phone, int expiresInSeconds, String devCode) {}
record ContactLookupRequest(List<String> phones) {}
record SaveContactRequest(String phone) {}
record ContactSaveView(String phone, UserView user) {}
record RegisterRequest(String name, String phone, String password) {}
record LoginRequest(String phone, String password) {}
record ProfileRequest(String name, String about, String avatarUrl) {}
record ReportRequest(Long reportedUserId, Long chatId, String reason) {}
record UserView(Long id, String name, String phone, String status, String avatarUrl, String about, boolean phoneVerified) {
    static UserView from(User user) {
        return new UserView(
                user.getId(),
                user.getName(),
                user.getPhone(),
                user.getStatus(),
                user.getAvatarUrl(),
                user.getAbout(),
                user.isPhoneVerified()
        );
    }
}
