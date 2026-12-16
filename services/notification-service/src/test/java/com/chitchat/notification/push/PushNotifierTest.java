package com.chitchat.notification.push;

import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;

import java.nio.charset.StandardCharsets;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyList;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class PushNotifierTest {
    private final ObjectMapper mapper = new ObjectMapper();
    private final UserDirectory directory = mock(UserDirectory.class);
    private final ExpoPushClient expo = mock(ExpoPushClient.class);
    private final PushProperties properties = new PushProperties();
    private PushNotifier notifier;

    private static final PushTarget BOB = new PushTarget(2L, "Bob", List.of(
            new PushTarget.Device("ExponentPushToken[bob]", "EXPO"),
            new PushTarget.Device("fcm-token", "FCM")
    ));

    @BeforeEach
    void setUp() {
        notifier = new PushNotifier(directory, expo, properties, mapper);
        when(directory.nameOf(1L)).thenReturn("Asha");
        when(expo.send(anyList())).thenReturn(List.of());
    }

    private static byte[] json(String value) {
        return value.getBytes(StandardCharsets.UTF_8);
    }

    @SuppressWarnings("unchecked")
    private List<ExpoPushClient.PushMessage> sent() {
        ArgumentCaptor<List<ExpoPushClient.PushMessage>> captor = ArgumentCaptor.forClass(List.class);
        verify(expo).send(captor.capture());
        return captor.getValue();
    }

    @Test
    void messagePushesEachRecipientExpoDeviceWithSenderAsTitle() throws Exception {
        when(directory.targets(List.of(2L), 1L)).thenReturn(List.of(BOB));

        notifier.onMessage(json("""
                {"id":"m1","chatId":7,"senderId":1,"recipientIds":[1,2],"content":"Lunch?","type":"TEXT","deleted":false}
                """));

        assertThat(sent()).singleElement().satisfies(push -> {
            assertThat(push.to()).isEqualTo("ExponentPushToken[bob]");
            assertThat(push.title()).isEqualTo("Asha");
            assertThat(push.body()).isEqualTo("Lunch?");
            assertThat(push.channelId()).isEqualTo("messages");
            assertThat(push.data()).containsEntry("chatId", 7L);
        });
    }

    @Test
    void contentCanBeKeptOffPushServices() throws Exception {
        properties.setIncludeContent(false);
        when(directory.targets(List.of(2L), 1L)).thenReturn(List.of(BOB));

        notifier.onMessage(json("""
                {"id":"m1","chatId":7,"senderId":1,"recipientIds":[2],"content":"secret","type":"TEXT"}
                """));

        assertThat(sent()).singleElement().satisfies(push -> assertThat(push.body()).isEqualTo("New message"));
    }

    @Test
    void deletedMessagesDoNotPush() throws Exception {
        notifier.onMessage(json("""
                {"id":"m1","chatId":7,"senderId":1,"recipientIds":[2],"deleted":true}
                """));

        verify(directory, never()).targets(any(), any());
        verify(expo, never()).send(anyList());
    }

    @Test
    void callInviteRingsOnlyInvitedParticipantsWithShortTtl() throws Exception {
        when(directory.targets(List.of(2L), 1L)).thenReturn(List.of(BOB));

        notifier.onCallInvite(json("""
                {"kind":"INCOMING_CALL","callId":"c1","fromUserId":1,
                 "call":{"id":"c1","chatId":7,"initiatorId":1,"media":"VIDEO","participants":[
                   {"userId":1,"state":"JOINED"},{"userId":2,"state":"INVITED"}]}}
                """));

        assertThat(sent()).singleElement().satisfies(push -> {
            assertThat(push.body()).isEqualTo("Incoming video call");
            assertThat(push.channelId()).isEqualTo("calls");
            assertThat(push.ttl()).isEqualTo(45);
        });
    }

    @Test
    void deadTokensAreForgotten() throws Exception {
        when(directory.targets(List.of(2L), 1L)).thenReturn(List.of(BOB));
        when(expo.send(anyList())).thenReturn(List.of("ExponentPushToken[bob]"));

        notifier.onMessage(json("""
                {"id":"m1","chatId":7,"senderId":1,"recipientIds":[2],"content":"hi","type":"TEXT"}
                """));

        verify(directory).forgetToken(eq("ExponentPushToken[bob]"));
    }

    @Test
    void expoErrorTicketsAreMatchedToTheirTokens() throws Exception {
        List<ExpoPushClient.PushMessage> batch = List.of(
                new ExpoPushClient.PushMessage("t1", "a", "b", null, null, null, null, null),
                new ExpoPushClient.PushMessage("t2", "a", "b", null, null, null, null, null)
        );
        var response = mapper.readTree("""
                {"data":[{"status":"ok","id":"x"},
                         {"status":"error","message":"gone","details":{"error":"DeviceNotRegistered"}}]}
                """);

        assertThat(ExpoPushClient.deadTokens(batch, response)).containsExactly("t2");
    }

    @Test
    void previewsDescribeMedia() throws Exception {
        assertThat(PushNotifier.preview(mapper.readTree("{\"type\":\"AUDIO\"}"))).isEqualTo("🎤 Voice message");
        assertThat(PushNotifier.preview(mapper.readTree("{\"type\":\"IMAGE\",\"content\":\"\"}"))).isEqualTo("📷 Photo");
    }
}
