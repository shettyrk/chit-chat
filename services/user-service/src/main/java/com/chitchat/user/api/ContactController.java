package com.chitchat.user.api;

import com.chitchat.user.dto.UserDtos;
import com.chitchat.user.service.UserAccountService;
import jakarta.validation.Valid;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;
import java.util.Map;

/**
 * Contact discovery and the caller's saved contact list.
 *
 * <p>Numbers uploaded to {@code /contacts/lookup} are normalised, matched and
 * discarded — they are never persisted.
 */
@RestController
@RequestMapping("/api/users/contacts")
public class ContactController {
    private final UserAccountService accounts;

    public ContactController(UserAccountService accounts) {
        this.accounts = accounts;
    }

    @PostMapping("/lookup")
    public List<UserDtos.UserView> lookup(
            @RequestHeader("X-User-Id") Long currentUserId,
            @RequestBody UserDtos.ContactLookupRequest request
    ) {
        return accounts.lookupContacts(currentUserId, request.phones());
    }

    @GetMapping
    public List<UserDtos.UserView> saved(@RequestHeader("X-User-Id") Long currentUserId) {
        return accounts.savedContacts(currentUserId);
    }

    @PostMapping
    public UserDtos.ContactSaveView save(
            @RequestHeader("X-User-Id") Long currentUserId,
            @Valid @RequestBody UserDtos.SaveContactRequest request
    ) {
        return accounts.saveContact(currentUserId, request.phone());
    }

    @DeleteMapping
    public Map<String, Object> delete(
            @RequestHeader("X-User-Id") Long currentUserId,
            @RequestParam("phone") String phone
    ) {
        return accounts.deleteContact(currentUserId, phone);
    }
}
