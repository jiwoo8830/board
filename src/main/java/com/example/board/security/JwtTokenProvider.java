package com.example.board.security;

import io.jsonwebtoken.Claims;
import io.jsonwebtoken.JwtException;
import io.jsonwebtoken.Jwts;
import io.jsonwebtoken.security.Keys;
import jakarta.annotation.PostConstruct;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

import javax.crypto.SecretKey;
import java.nio.charset.StandardCharsets;
import java.util.Date;
import java.util.UUID;

/**
 * JWT 발급과 검증을 전담하는 클래스.
 * - generateToken: 로그인 성공 시 토큰 발급
 * - validateToken / getUsername: 요청이 들어올 때마다 토큰 검사
 */
@Slf4j
@Component //스프링 빈 등록
public class JwtTokenProvider {
    //설정파일에 있는 jwt.secret
    @Value("${jwt.secret}")
    private String secretKey;
    //설정파일에 있는 jwt.expiration
    @Value("${jwt.expiration}")
    private long expirationMs;

    @Value("${jwt.expiration}")
    private long accessTokenExpirationMs;

    @Value("${jwt.refresh-expiration}")
    private long refreshTokenExpirationMs;

    private SecretKey key;

    @PostConstruct
    protected void init() {
        // application.yml의 jwt.secret 문자열을 HS256용 키로 변환
        this.key = Keys.hmacShaKeyFor(secretKey.getBytes(StandardCharsets.UTF_8));
    }

    //로그인 하면 토큰발행
    public String generateAccessToken(String username, String role) {
        Date now = new Date();//현재날짜
        Date expiry = new Date(now.getTime() + accessTokenExpirationMs);//현재날짜 + 1시간

        return Jwts.builder()
                .subject(username)
                .claim("role", role)
                .claim("type", "access")
                .issuedAt(now)
                .expiration(expiry)
                .signWith(key)
                .compact();
    }

    public String generateRefreshToken(String username) {
        Date now = new Date();
        Date expiry = new Date(now.getTime() + refreshTokenExpirationMs);

        return Jwts.builder()
                .subject(username)
                .claim("type", "refresh")
                .id(UUID.randomUUID().toString())
                .issuedAt(now)
                .expiration(expiry)
                .signWith(key)
                .compact();
    }

    public long getAccessTokenExpirationMs() {
        return accessTokenExpirationMs;
    }

    public long getRefreshTokenExpirationMs() {
        return refreshTokenExpirationMs;
    }
    //유효기간
    public long getExpirationMs() {
        return expirationMs;
    }
    //토큰을 파싱해서 유저네임을 반환
    public String getUsername(String token) {
        return parseClaims(token).getSubject();
    }
    //토큰을 파싱해서 유저의 권한 반환
    public String getRole(String token) {
        return parseClaims(token).get("role", String.class);
    }

    /**
     * 토큰이 유효한지 검사한다. (서명 위조, 만료, 형식 오류 등을 모두 걸러냄)
     */
    public boolean validateAccessToken(String token) {
        return validateTokenType(token, "access");
    }

    public boolean validateRefreshToken(String token) {
        return validateTokenType(token, "refresh");
    }

    private boolean validateTokenType(String token, String expectedType) {
        try {
            Claims claims = parseClaims(token);
            return expectedType.equals(claims.get("type", String.class))
                    && claims.getSubject() != null
                    && !claims.getSubject().isBlank()
                    && claims.getExpiration() != null;
        } catch (JwtException | IllegalArgumentException e) {
            log.debug("유효하지 않은 JWT 토큰입니다.");
            return false;
        }
    }
    // 토큰을 검사하는 메소드
    private Claims parseClaims(String token) {
        return Jwts.parser()
                .verifyWith(key)
                .build()
                .parseSignedClaims(token)
                .getPayload();
    }
}
