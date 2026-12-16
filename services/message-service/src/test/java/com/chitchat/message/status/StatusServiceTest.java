package com.chitchat.message.status;

import com.chitchat.common.config.ChitChatProperties;
import com.chitchat.common.crypto.PayloadCipher;
import com.chitchat.message.media.MediaUrlSigner;
import com.chitchat.message.service.BlockRegistry;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.web.server.ResponseStatusException;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Optional;
import java.util.Set;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyCollection;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class StatusServiceTest {
    private static final Instant NOW = Instant.parse("2026-12-16T10:00:00Z");
    private static final long ME = 1L;
    private static final long FRIEND = 2L;
    private static final long STRANGER = 3L;

    private final StatusRepository statuses = mock(StatusRepository.class);
    private final StatusViewRepository views = mock(StatusViewRepository.class);
    private final StatusAudience audience = mock(StatusAudience.class);
    private final BlockRegistry blocks = mock(BlockRegistry.class);
    private final PayloadCipher cipher = new PayloadCipher("test-key-test-key-test-key-test-key");
    private StatusService service;

    @BeforeEach
    void setUp() {
        ChitChatProperties properties = new ChitChatProperties();
        properties.getCrypto().setKey("test-key-test-key-test-key-test-key");
        MediaUrlSigner signer = new MediaUrlSigner(properties, Duration.ofHours(24));
        service = new StatusService(
                statuses, views, audience, blocks, cipher, signer, Duration.ofHours(24),
                Clock.fixed(NOW, ZoneOffset.UTC)
        );
        when(blocks.blockedBy(anyLong())).thenReturn(Set.of());
        when(audience.visibleAuthors(ME)).thenReturn(Set.of(FRIEND));
        when(audience.canSee(anyLong(), anyLong()))
                .thenAnswer(call -> call.getArgument(0).equals(call.getArgument(1))
                        || (call.getArgument(0).equals(ME) && call.getArgument(1).equals(FRIEND)));
        when(statuses.save(any())).thenAnswer(call -> call.getArgument(0));
    }

    private static StatusEntity status(String id, long authorId, Instant createdAt) {
        StatusEntity status = new StatusEntity();
        status.setId(id);
        status.setAuthorId(authorId);
        status.setType(StatusType.TEXT);
        status.setCreatedAt(createdAt);
        status.setExpiresAt(createdAt.plus(Duration.ofHours(24)));
        return status;
    }

    @Test
    void textStatusIsEncryptedAtRestAndExpiresInADay() {
        StatusDtos.StatusView view = service.create(ME,
                new StatusDtos.CreateStatusRequest(StatusType.TEXT, "  Hello  ", null, "#4f46e5"));

        assertThat(view.content()).isEqualTo("Hello");
        assertThat(view.expiresAt()).isEqualTo(NOW.plus(Duration.ofHours(24)));
        assertThat(view.backgroundColor()).isEqualTo("#4f46e5");
        verify(statuses).save(org.mockito.ArgumentMatchers.argThat(saved -> !"Hello".equals(saved.getContent())));
    }

    @Test
    void textStatusNeedsContent() {
        assertThatThrownBy(() -> service.create(ME, new StatusDtos.CreateStatusRequest(StatusType.TEXT, "  ", null, null)))
                .isInstanceOf(ResponseStatusException.class);
    }

    @Test
    void mediaStatusMustUseAnUploadedFile() {
        assertThatThrownBy(() -> service.create(ME,
                new StatusDtos.CreateStatusRequest(StatusType.IMAGE, null, "https://evil.example/x.png", null)))
                .isInstanceOf(ResponseStatusException.class);

        StatusDtos.StatusView view = service.create(ME,
                new StatusDtos.CreateStatusRequest(StatusType.IMAGE, "caption", "/api/media/a.png?exp=1&sig=x", "#000000"));
        // Stored canonical, served freshly signed; colours only apply to text.
        assertThat(view.mediaUrl()).startsWith("/api/media/a.png?exp=");
        assertThat(view.backgroundColor()).isNull();
    }

    @Test
    void feedShowsMutualContactsExceptBlockedOnes() {
        when(audience.visibleAuthors(ME)).thenReturn(Set.of(FRIEND, STRANGER));
        when(blocks.blockedBy(STRANGER)).thenReturn(Set.of(ME));
        when(statuses.findLive(eq(List.of(ME)), any())).thenReturn(List.of());
        when(statuses.findLive(eq(List.of(FRIEND)), any()))
                .thenReturn(List.of(status("s1", FRIEND, NOW.minusSeconds(60))));
        when(views.viewedBy(eq(ME), anyCollection())).thenReturn(List.of("s1"));

        StatusDtos.StatusFeed feed = service.feed(ME);

        assertThat(feed.others()).singleElement().satisfies(group -> {
            assertThat(group.authorId()).isEqualTo(FRIEND);
            assertThat(group.items()).singleElement().satisfies(item -> assertThat(item.viewed()).isTrue());
        });
    }

    @Test
    void viewingSomeoneOutsideYourContactsLooksLikeNotFound() {
        when(statuses.findById("s1")).thenReturn(Optional.of(status("s1", STRANGER, NOW.minusSeconds(60))));

        assertThatThrownBy(() -> service.markViewed(ME, "s1"))
                .isInstanceOfSatisfying(ResponseStatusException.class,
                        ex -> assertThat(ex.getStatusCode().value()).isEqualTo(404));
        verify(views, never()).recordView(anyString(), anyLong(), any());
    }

    @Test
    void ownViewsAreNotCounted() {
        when(statuses.findById("s1")).thenReturn(Optional.of(status("s1", ME, NOW.minusSeconds(60))));

        service.markViewed(ME, "s1");

        verify(views, never()).recordView(anyString(), anyLong(), any());
    }

    @Test
    void friendViewIsRecorded() {
        when(statuses.findById("s1")).thenReturn(Optional.of(status("s1", FRIEND, NOW.minusSeconds(60))));

        service.markViewed(ME, "s1");

        verify(views).recordView("s1", ME, NOW);
    }

    @Test
    void expiredStatusCannotBeViewed() {
        when(statuses.findById("s1")).thenReturn(Optional.of(status("s1", FRIEND, NOW.minus(Duration.ofHours(25)))));

        assertThatThrownBy(() -> service.markViewed(ME, "s1")).isInstanceOf(ResponseStatusException.class);
    }

    @Test
    void onlyTheAuthorSeesViewersOrDeletes() {
        when(statuses.findById("s1")).thenReturn(Optional.of(status("s1", FRIEND, NOW.minusSeconds(60))));

        assertThatThrownBy(() -> service.viewers(ME, "s1")).isInstanceOf(ResponseStatusException.class);
        assertThatThrownBy(() -> service.delete(ME, "s1")).isInstanceOf(ResponseStatusException.class);
    }
}
