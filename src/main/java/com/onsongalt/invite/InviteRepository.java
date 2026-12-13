package com.onsongalt.invite;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;

import jakarta.persistence.LockModeType;
import java.time.Instant;
import java.util.List;
import java.util.Optional;

public interface InviteRepository extends JpaRepository<Invite, Long> {

    Optional<Invite> findByTokenHash(String tokenHash);

    /** Row lock so two people can't redeem the same link at once. */
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    Optional<Invite> findWithLockByTokenHash(String tokenHash);

    List<Invite> findByUsedAtIsNullAndExpiresAtAfterOrderByCreatedAtDesc(Instant now);
}
