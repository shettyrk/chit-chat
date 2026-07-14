package com.example.messaging.user;

import jakarta.persistence.*;
import java.time.Instant;
import java.util.HashSet;
import java.util.Set;

@Entity
@Table(name = "users")
public class User {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;
    private String name;
    @Column(unique = true, nullable = false)
    private String phone;
    private String passwordHash;
    private String status = "OFFLINE";
    private String avatarUrl;
    private String about = "Hey there! I am using Chit Chat.";
    private boolean phoneVerified;
    private boolean deleted;
    private Instant createdAt = Instant.now();
    @ElementCollection(fetch = FetchType.EAGER)
    @CollectionTable(name = "user_saved_contacts", joinColumns = @JoinColumn(name = "owner_id"))
    @Column(name = "phone")
    private Set<String> savedContactPhones = new HashSet<>();
    @ElementCollection(fetch = FetchType.EAGER)
    @CollectionTable(name = "user_blocked_users", joinColumns = @JoinColumn(name = "owner_id"))
    @Column(name = "blocked_user_id")
    private Set<Long> blockedUserIds = new HashSet<>();

    public Long getId() { return id; }
    public String getName() { return name; }
    public void setName(String name) { this.name = name; }
    public String getPhone() { return phone; }
    public void setPhone(String phone) { this.phone = phone; }
    public String getPasswordHash() { return passwordHash; }
    public void setPasswordHash(String passwordHash) { this.passwordHash = passwordHash; }
    public String getStatus() { return status; }
    public void setStatus(String status) { this.status = status; }
    public String getAvatarUrl() { return avatarUrl; }
    public void setAvatarUrl(String avatarUrl) { this.avatarUrl = avatarUrl; }
    public String getAbout() { return about; }
    public void setAbout(String about) { this.about = about; }
    public boolean isPhoneVerified() { return phoneVerified; }
    public void setPhoneVerified(boolean phoneVerified) { this.phoneVerified = phoneVerified; }
    public boolean isDeleted() { return deleted; }
    public void setDeleted(boolean deleted) { this.deleted = deleted; }
    public Instant getCreatedAt() { return createdAt; }
    public Set<String> getSavedContactPhones() { return savedContactPhones; }
    public void setSavedContactPhones(Set<String> savedContactPhones) { this.savedContactPhones = savedContactPhones; }
    public Set<Long> getBlockedUserIds() { return blockedUserIds; }
    public void setBlockedUserIds(Set<Long> blockedUserIds) { this.blockedUserIds = blockedUserIds; }
}
