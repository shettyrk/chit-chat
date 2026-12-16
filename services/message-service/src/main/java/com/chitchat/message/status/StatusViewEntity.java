package com.chitchat.message.status;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Index;
import jakarta.persistence.Table;
import jakarta.persistence.UniqueConstraint;

import java.time.Instant;

/** That one person has seen one status. */
@Entity
@Table(
        name = "status_views",
        uniqueConstraints = @UniqueConstraint(
                name = "uk_status_views_status_viewer",
                columnNames = {"status_id", "viewer_id"}
        ),
        indexes = @Index(name = "idx_status_views_viewer", columnList = "viewer_id")
)
public class StatusViewEntity {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "status_id", nullable = false, length = 36)
    private String statusId;

    @Column(name = "viewer_id", nullable = false)
    private Long viewerId;

    @Column(name = "viewed_at", nullable = false)
    private Instant viewedAt;

    protected StatusViewEntity() {
    }

    public StatusViewEntity(String statusId, Long viewerId, Instant viewedAt) {
        this.statusId = statusId;
        this.viewerId = viewerId;
        this.viewedAt = viewedAt;
    }

    public Long getId() {
        return id;
    }

    public String getStatusId() {
        return statusId;
    }

    public Long getViewerId() {
        return viewerId;
    }

    public Instant getViewedAt() {
        return viewedAt;
    }
}
