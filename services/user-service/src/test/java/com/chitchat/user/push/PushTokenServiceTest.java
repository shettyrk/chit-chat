package com.chitchat.user.push;

import com.chitchat.user.domain.User;
import com.chitchat.user.domain.UserRepository;
import org.junit.jupiter.api.Test;
import org.springframework.web.server.ResponseStatusException;

import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.Set;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyCollection;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class PushTokenServiceTest {
    private final PushTokenRepository tokens = mock(PushTokenRepository.class);
    private final UserRepository users = mock(UserRepository.class);
    private final PushTokenService service = new PushTokenService(tokens, users);

    private static User user(long id, Set<Long> blocked) {
        User user = mock(User.class);
        when(user.getId()).thenReturn(id);
        when(user.getName()).thenReturn("User " + id);
        when(user.isDeleted()).thenReturn(false);
        when(user.getBlockedUserIds()).thenReturn(blocked);
        return user;
    }

    private static PushTokenEntity token(long userId, String value) {
        PushTokenEntity entity = new PushTokenEntity();
        entity.setUserId(userId);
        entity.setToken(value);
        entity.setPlatform(PushPlatform.EXPO);
        entity.setCreatedAt(Instant.now());
        entity.setUpdatedAt(Instant.now());
        return entity;
    }

    @Test
    void rejectsNonExpoTokensForExpo() {
        assertThatThrownBy(() -> service.register(1L, "not-a-token", PushPlatform.EXPO))
                .isInstanceOf(ResponseStatusException.class);
    }

    @Test
    void registeringAKnownTokenMovesItToTheNewAccount() {
        PushTokenEntity existing = token(9L, "ExponentPushToken[abc]");
        when(tokens.findByToken("ExponentPushToken[abc]")).thenReturn(Optional.of(existing));
        when(tokens.findByUserIdIn(any())).thenReturn(List.of(existing));

        service.register(1L, "ExponentPushToken[abc]", PushPlatform.EXPO);

        assertThat(existing.getUserId()).isEqualTo(1L);
        verify(tokens).save(existing);
    }

    @Test
    void targetsSkipAnyoneOnEitherSideOfABlockWithTheSender() {
        User sender = user(1L, Set.of(3L));
        User friend = user(2L, Set.of());
        User blockedBySender = user(3L, Set.of());
        User blocksSender = user(4L, Set.of(1L));
        when(users.findById(1L)).thenReturn(Optional.of(sender));
        when(tokens.findByUserIdIn(anyCollection())).thenReturn(List.of(
                token(2L, "ExponentPushToken[2]"),
                token(3L, "ExponentPushToken[3]"),
                token(4L, "ExponentPushToken[4]")
        ));
        when(users.findAllById(any())).thenReturn(List.of(friend, blockedBySender, blocksSender));

        List<PushTokenService.PushTarget> targets = service.targets(List.of(2L, 3L, 4L), 1L);

        assertThat(targets).extracting(PushTokenService.PushTarget::userId).containsExactly(2L);
    }
}
