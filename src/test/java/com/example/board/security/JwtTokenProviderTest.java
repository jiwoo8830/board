package com.example.board.security;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.test.util.ReflectionTestUtils;

import static org.junit.jupiter.api.Assertions.*;

class JwtTokenProviderTest {

    private JwtTokenProvider provider;

    @BeforeEach
    void setUp() {
        provider = new JwtTokenProvider();
        ReflectionTestUtils.setField(provider, "secretKey", "test-only-key-with-at-least-32-bytes-1234567890");
        ReflectionTestUtils.setField(provider, "accessTokenExpirationMs", 60000L);
        ReflectionTestUtils.setField(provider, "refreshTokenExpirationMs", 120000L);
        provider.init();
    }

    @Test
    void accessAndRefreshTokensAreNotInterchangeable() {
        String access = provider.generateAccessToken("student", "ROLE_USER");
        String refresh = provider.generateRefreshToken("student");

        assertTrue(provider.validateAccessToken(access));
        assertFalse(provider.validateRefreshToken(access));
        assertTrue(provider.validateRefreshToken(refresh));
        assertFalse(provider.validateAccessToken(refresh));
    }

    @Test
    void refreshTokensAreUniqueEvenWhenIssuedImmediately() {
        assertNotEquals(provider.generateRefreshToken("student"),
                provider.generateRefreshToken("student"));
    }

    @Test
    void malformedAndExpiredTokensAreRejected() {
        assertFalse(provider.validateAccessToken("invalid"));
        ReflectionTestUtils.setField(provider, "refreshTokenExpirationMs", -1000L);
        assertFalse(provider.validateRefreshToken(provider.generateRefreshToken("student")));
    }
}
