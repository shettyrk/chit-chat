package com.chitchat.user.domain;

import jakarta.persistence.CollectionTable;
import jakarta.persistence.Column;
import jakarta.persistence.ElementCollection;
import jakarta.persistence.Entity;
import jakarta.persistence.FetchType;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Index;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.Table;

import java.time.Instant;
import java.util.HashSet;
import java.util.Set;

@Entity
@Table(
        name = "users",
        indexes = @Index(name = "idx_users_phone", columnList = "phone", unique = true)
)
public class User {
    public static final String DEFAULT_ABOUT = "Hey there! I am using Chit Chat.";

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(length = 120)
    private String name;

    @Column(nullable = false, unique = true, length = 32)
    private String phone;

    @Column(name = "password_hash", length = 100)
    private String passwordHash;

    @Column(length = 16)
    private String status = "OFFLINE";

    @Column(name = "avatar_url", length = 512)
    private String avatarUrl;

    @Column(length = 200)
    private String about = DEFAULT_ABOUT;

    @Column(name = "phone_verified", nullable = false)
    private boolean phoneVerified;

    @Column(nullable = false)
    private boolean deleted;

    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt = Instant.now();

    /**
     * Contact discovery is opt-in: a user only sees profiles of numbers they
     * have explicitly saved.
     */
    @ElementCollection(fetch = FetchType.LAZY)
    @CollectionTable(name = "user_saved_contacts", joinColumns = @JoinColumn(name = "owner_id"))
    @Column(name = "phone", length = 32)
    private Set<String> savedContactPhones = new HashSet<>();

    @ElementCollection(fetch = FetchType.LAZY)
    @CollectionTable(name = "user_blocked_users", joinColumns = @JoinColumn(name = "owner_id"))
    @Column(name = "blocked_user_id")
    private Set<Long> blockedUserIds = new HashSet<>();

    public Long getId() {
        return id;
    }

    public String getName() {
        return name;
    }

    public void setName(String name) {
        this.name = name;
    }

    public String getPhone() {
        return phone;
    }

    public void setPhone(String phone) {
        this.phone = phone;
    }

    public String getPasswordHash() {
        return passwordHash;
    }

    public void setPasswordHash(String passwordHash) {
        this.passwordHash = passwordHash;
    }

    public String getStatus() {
        return status;
    }

    public void setStatus(String status) {
        this.status = status;
    }

    public String getAvatarUrl() {
        return avatarUrl;
    }

    public void setAvatarUrl(String avatarUrl) {
        this.avatarUrl = avatarUrl;
    }

    public String getAbout() {
        return about;
    }

    public void setAbout(String about) {
        this.about = about;
    }

    public boolean isPhoneVerified() {
        return phoneVerified;
    }

    public void setPhoneVerified(boolean phoneVerified) {
        this.phoneVerified = phoneVerified;
    }

    public boolean isDeleted() {
        return deleted;
    }

    public void setDeleted(boolean deleted) {
        this.deleted = deleted;
    }

    public Instant getCreatedAt() {
        return createdAt;
    }

    public Set<String> getSavedContactPhones() {
        return savedContactPhones;
    }

    public void setSavedContactPhones(Set<String> savedContactPhones) {
        this.savedContactPhones = savedContactPhones;
    }

    public Set<Long> getBlockedUserIds() {
        return blockedUserIds;
    }

    public void setBlockedUserIds(Set<Long> blockedUserIds) {
        this.blockedUserIds = blockedUserIds;
    }
}
