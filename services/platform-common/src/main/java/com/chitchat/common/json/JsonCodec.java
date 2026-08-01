package com.chitchat.common.json;

import com.fasterxml.jackson.databind.ObjectMapper;

/**
 * Thin Jackson wrapper for NATS payloads, which are plain byte arrays.
 *
 * <p>Replaces the per-service {@code MessageJson} copies. Serialization failures
 * here indicate a programming error rather than bad input, so they surface as
 * unchecked exceptions.
 */
public class JsonCodec {
    private final ObjectMapper mapper;

    public JsonCodec(ObjectMapper mapper) {
        this.mapper = mapper;
    }

    public byte[] bytes(Object value) {
        try {
            return mapper.writeValueAsBytes(value);
        } catch (Exception ex) {
            throw new IllegalStateException("Failed to serialize " + value.getClass().getName(), ex);
        }
    }

    public <T> T read(byte[] bytes, Class<T> type) {
        try {
            return mapper.readValue(bytes, type);
        } catch (Exception ex) {
            throw new IllegalStateException("Failed to deserialize " + type.getName(), ex);
        }
    }

    public String string(Object value) {
        try {
            return mapper.writeValueAsString(value);
        } catch (Exception ex) {
            throw new IllegalStateException("Failed to serialize " + value.getClass().getName(), ex);
        }
    }

    public ObjectMapper mapper() {
        return mapper;
    }
}
