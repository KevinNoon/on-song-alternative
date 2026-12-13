package com.onsongalt.invite;

import com.onsongalt.user.AppUser;
import com.onsongalt.user.Role;
import com.onsongalt.user.UserService;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.Base64;
import java.util.HexFormat;
import java.util.List;

@Service
@Transactional(readOnly = true)
public class InviteService {

    static final Duration VALIDITY = Duration.ofDays(7);
    private static final SecureRandom RANDOM = new SecureRandom();

    private final InviteRepository repository;
    private final UserService userService;
    private final Clock clock;

    public InviteService(InviteRepository repository, UserService userService, Clock clock) {
        this.repository = repository;
        this.userService = userService;
        this.clock = clock;
    }

    /** A new invite plus the raw token, which is only ever available at creation time. */
    public record Created(Invite invite, String token) {
    }

    @Transactional
    public Created create(Role role, String displayName, String createdBy) {
        byte[] bytes = new byte[32];
        RANDOM.nextBytes(bytes);
        String token = Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
        Instant now = clock.instant();
        String name = displayName == null || displayName.isBlank() ? null : displayName.strip();
        Invite invite = repository.save(new Invite(hash(token), role, name, createdBy, now, now.plus(VALIDITY)));
        return new Created(invite, token);
    }

    public List<Invite> pending() {
        return repository.findByUsedAtIsNullAndExpiresAtAfterOrderByCreatedAtDesc(clock.instant());
    }

    public Invite lookup(String token) {
        return repository.findByTokenHash(hash(token))
                .filter(i -> i.isUsable(clock.instant()))
                .orElseThrow(InviteException::new);
    }

    @Transactional
    public AppUser accept(String token, String username, String displayName, String password) {
        Instant now = clock.instant();
        Invite invite = repository.findWithLockByTokenHash(hash(token))
                .filter(i -> i.isUsable(now))
                .orElseThrow(InviteException::new);
        String name = displayName == null || displayName.isBlank() ? invite.getDisplayName() : displayName;
        AppUser user = userService.create(username, name, password, invite.getRole());
        invite.markUsed(user.getUsername(), now);
        return user;
    }

    @Transactional
    public void revoke(long id) {
        repository.deleteById(id);
    }

    static String hash(String token) {
        try {
            byte[] digest = MessageDigest.getInstance("SHA-256").digest(token.getBytes(StandardCharsets.UTF_8));
            return HexFormat.of().formatHex(digest);
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException("SHA-256 unavailable", e);
        }
    }
}
