package com.chitchat.user.service;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.ValueSource;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class PhoneNumberNormalizerTest {
    private final PhoneNumberNormalizer normalizer = new PhoneNumberNormalizer("+91");

    @ParameterizedTest
    @CsvSource({
            // Already international.
            "'+919876543210', '+919876543210'",
            // Formatting characters are stripped.
            "'+91 98765 43210', '+919876543210'",
            "'+91-98765-43210', '+919876543210'",
            "'(+91) 98765 43210', '+919876543210'",
            // Bare national number gains the default country code.
            "'9876543210', '+919876543210'",
            // 00 prefix is the other way of writing +.
            "'00919876543210', '+919876543210'",
            // A different country code is preserved.
            "'+14155552671', '+14155552671'",
    })
    void normalisesToE164(String input, String expected) {
        assertThat(normalizer.normalize(input)).isEqualTo(expected);
    }

    @Test
    void treatsNumbersAlreadyCarryingTheCountryCodeAsInternational() {
        // 12 digits starting with the country code: do not prepend it twice.
        assertThat(normalizer.normalize("919876543210")).isEqualTo("+919876543210");
    }

    @ParameterizedTest
    @ValueSource(strings = {"", "   ", "abc", "+", "12", "+0123456789"})
    void rejectsInvalidInput(String input) {
        assertThatThrownBy(() -> normalizer.normalize(input))
                .isInstanceOf(IllegalArgumentException.class);
    }

    @Test
    void rejectsNull() {
        assertThatThrownBy(() -> normalizer.normalize(null))
                .isInstanceOf(IllegalArgumentException.class);
    }

    @Test
    void requiresAnExplicitCountryCodeWhenNoDefaultIsConfigured() {
        PhoneNumberNormalizer noDefault = new PhoneNumberNormalizer("");
        assertThatThrownBy(() -> noDefault.normalize("9876543210"))
                .isInstanceOf(IllegalArgumentException.class);
        assertThat(noDefault.normalize("+919876543210")).isEqualTo("+919876543210");
    }
}
