package com.chitchat.user.service;

import com.chitchat.user.domain.User;
import com.chitchat.user.domain.UserRepository;
import com.chitchat.user.dto.UserDtos;
import com.chitchat.user.push.PushTokenService;
import org.springframework.http.HttpStatus;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;

/**
 * Account lifecycle: OTP sign-in, registration, profile and contacts.
 *
 * <p>Split out of the 382-line {@code UserController}, which previously held
 * routing, validation, persistence and JWT minting in one class.
 */
@Service
public class UserAccountService {
    private final UserRepository users;
    private final PasswordEncoder passwordEncoder;
    private final PhoneNumberNormalizer phoneNumbers;
    private final OtpService otp;
    private final TokenService tokens;
    private final PushTokenService pushTokens;

    public UserAccountService(
            UserRepository users,
            PasswordEncoder passwordEncoder,
            PhoneNumberNormalizer phoneNumbers,
            OtpService otp,
            TokenService tokens,
            PushTokenService pushTokens
    ) {
        this.users = users;
        this.passwordEncoder = passwordEncoder;
        this.phoneNumbers = phoneNumbers;
        this.otp = otp;
        this.tokens = tokens;
        this.pushTokens = pushTokens;
    }

    public UserDtos.OtpStartView startOtp(String rawPhone) {
        String phone = normalize(rawPhone);
        OtpService.Result result = otp.start(phone);
        return new UserDtos.OtpStartView(phone, result.expiresInSeconds(), result.devCode());
    }

    @Transactional
    public UserDtos.SessionView verifyOtp(UserDtos.OtpVerifyRequest request) {
        String phone = normalize(request.phone());
        otp.verify(phone, request.code());

        User user = findActiveByPhone(request.phone(), phone).orElseGet(() -> {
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
        if (request.name() != null && !request.name().isBlank()
                && !request.name().trim().equals(user.getName())) {
            user.setName(request.name().trim());
            changed = true;
        }
        if (changed) {
            user = users.save(user);
        }
        return session(user);
    }

    @Transactional
    public UserDtos.UserView register(UserDtos.RegisterRequest request) {
        String phone = normalize(request.phone());
        if (findActiveByPhone(request.phone(), phone).isPresent()) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Phone is already registered");
        }
        User user = new User();
        user.setName(displayName(request.name(), phone));
        user.setPhone(phone);
        user.setPasswordHash(passwordEncoder.encode(request.password()));
        return UserDtos.UserView.from(users.save(user));
    }

    public UserDtos.SessionView login(UserDtos.LoginRequest request) {
        String phone = normalize(request.phone());
        User user = findActiveByPhone(request.phone(), phone)
                .filter(candidate -> candidate.getPasswordHash() != null)
                .filter(candidate -> passwordEncoder.matches(request.password(), candidate.getPasswordHash()))
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Invalid credentials"));
        return session(user);
    }

    @Transactional(readOnly = true)
    public UserDtos.UserView requireVisibleProfile(Long currentUserId, Long targetUserId) {
        User target = users.findById(targetUserId)
                .filter(candidate -> !candidate.isDeleted())
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "User not found"));
        if (currentUserId.equals(target.getId())) {
            return UserDtos.UserView.from(target);
        }
        User owner = requireUser(currentUserId);
        if (!owner.getSavedContactPhones().contains(target.getPhone())) {
            throw new ResponseStatusException(
                    HttpStatus.FORBIDDEN, "Save this user's phone number to view their profile"
            );
        }
        return UserDtos.UserView.from(target);
    }

    @Transactional
    public UserDtos.UserView updateProfile(Long userId, UserDtos.ProfileRequest request) {
        User user = requireUser(userId);
        if (request.name() != null && !request.name().isBlank()) {
            user.setName(request.name().trim());
        }
        if (request.about() != null) {
            user.setAbout(request.about().isBlank() ? User.DEFAULT_ABOUT : request.about().trim());
        }
        if (request.avatarUrl() != null) {
            user.setAvatarUrl(request.avatarUrl().isBlank() ? null : request.avatarUrl().trim());
        }
        return UserDtos.UserView.from(users.save(user));
    }

    @Transactional
    public UserDtos.UserView updateStatus(Long userId, String status) {
        User user = requireUser(userId);
        user.setStatus(status == null || status.isBlank() ? "OFFLINE" : status);
        return UserDtos.UserView.from(users.save(user));
    }

    /**
     * Soft-deletes the account, scrubs personal fields and ends every session.
     *
     * <p>Revoking the tokens is not optional cleanup: without it a deleted
     * account keeps a working access token for the rest of its life, and a
     * working refresh token for a month.
     */
    @Transactional
    public Map<String, Object> deleteAccount(Long userId, String accessToken) {
        User user = requireUser(userId);
        tokens.revokeAllSessions(userId, accessToken);
        // A deleted account must stop receiving pushes on its devices at once.
        pushTokens.forgetUser(userId);
        user.setDeleted(true);
        user.setName("Deleted user");
        user.setPhone("deleted:" + userId);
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

    // -- contacts ---------------------------------------------------------

    /**
     * Matches uploaded phone numbers against registered users. The uploaded
     * list is never stored.
     */
    @Transactional(readOnly = true)
    public List<UserDtos.UserView> lookupContacts(Long currentUserId, List<String> rawPhones) {
        if (rawPhones == null || rawPhones.isEmpty()) {
            return List.of();
        }
        Set<String> phones = new LinkedHashSet<>();
        for (String rawPhone : rawPhones) {
            tryNormalize(rawPhone).ifPresent(phones::add);
        }
        if (phones.isEmpty()) {
            return List.of();
        }
        return users.findByPhoneIn(phones).stream()
                .filter(user -> !user.isDeleted())
                .filter(user -> !user.getId().equals(currentUserId))
                .map(UserDtos.UserView::from)
                .toList();
    }

    @Transactional(readOnly = true)
    public List<UserDtos.UserView> savedContacts(Long currentUserId) {
        User owner = requireUser(currentUserId);
        if (owner.getSavedContactPhones().isEmpty()) {
            return List.of();
        }
        return users.findByPhoneIn(owner.getSavedContactPhones()).stream()
                .filter(user -> !user.isDeleted())
                .filter(user -> !user.getId().equals(owner.getId()))
                .map(UserDtos.UserView::from)
                .toList();
    }

    @Transactional
    public UserDtos.ContactSaveView saveContact(Long currentUserId, String rawPhone) {
        String phone = normalize(rawPhone);
        User owner = requireUser(currentUserId);
        if (phone.equals(owner.getPhone())) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Cannot save your own number as a contact");
        }
        owner.getSavedContactPhones().add(phone);
        users.save(owner);

        UserDtos.UserView contact = users.findByPhone(phone)
                .filter(user -> !user.isDeleted())
                .filter(user -> !user.getId().equals(currentUserId))
                .map(UserDtos.UserView::from)
                .orElse(null);
        return new UserDtos.ContactSaveView(phone, contact);
    }

    @Transactional
    public Map<String, Object> deleteContact(Long currentUserId, String rawPhone) {
        String phone = normalize(rawPhone);
        User owner = requireUser(currentUserId);
        boolean removed = owner.getSavedContactPhones().remove(phone);
        if (removed) {
            users.save(owner);
        }
        return Map.of("phone", phone, "removed", removed);
    }

    // -- helpers ----------------------------------------------------------

    public User requireUser(Long userId) {
        return users.findById(userId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "User not found"));
    }

    public UserRepository repository() {
        return users;
    }

    private UserDtos.SessionView session(User user) {
        return tokens.startSession(user);
    }

    private Optional<User> findActiveByPhone(String rawPhone, String normalizedPhone) {
        Optional<User> match = users.findByPhone(normalizedPhone);
        if (match.isEmpty()) {
            String raw = rawPhone == null ? "" : rawPhone.trim();
            if (!raw.isBlank() && !raw.equals(normalizedPhone)) {
                match = users.findByPhone(raw);
            }
        }
        return match.filter(candidate -> !candidate.isDeleted());
    }

    private String normalize(String phone) {
        try {
            return phoneNumbers.normalize(phone);
        } catch (IllegalArgumentException ex) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, ex.getMessage());
        }
    }

    private Optional<String> tryNormalize(String phone) {
        try {
            return Optional.of(phoneNumbers.normalize(phone));
        } catch (IllegalArgumentException ex) {
            return Optional.empty();
        }
    }

    private String displayName(String name, String phone) {
        if (name != null && !name.isBlank()) {
            return name.trim();
        }
        return "User " + phone.substring(Math.max(0, phone.length() - 4));
    }
}
