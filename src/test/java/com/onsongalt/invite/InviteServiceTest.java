package com.onsongalt.invite;

import com.onsongalt.user.AppUser;
import com.onsongalt.user.Role;
import com.onsongalt.user.UserService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class InviteServiceTest {

    private static final Instant NOW = Instant.parse("2026-12-13T12:00:00Z");

    @Mock
    private InviteRepository repository;
    @Mock
    private UserService userService;

    private InviteService service;

    @BeforeEach
    void setUp() {
        service = new InviteService(repository, userService, Clock.fixed(NOW, ZoneOffset.UTC));
    }

    @Test
    void storesOnlyAHashOfTheTokenAndExpiresInAWeek() {
        when(repository.save(any(Invite.class))).thenAnswer(inv -> inv.getArgument(0));

        InviteService.Created created = service.create(Role.MEMBER, "  Alex ", "lead");

        ArgumentCaptor<Invite> saved = ArgumentCaptor.forClass(Invite.class);
        verify(repository).save(saved.capture());
        assertThat(created.token()).hasSizeGreaterThanOrEqualTo(43);
        assertThat(saved.getValue().getDisplayName()).isEqualTo("Alex");
        assertThat(saved.getValue().getExpiresAt()).isEqualTo(NOW.plus(InviteService.VALIDITY));
        assertThat(InviteService.hash(created.token())).hasSize(64).isNotEqualTo(created.token());
    }

    @Test
    void acceptCreatesUserWithInvitedRoleAndConsumesInvite() {
        Invite invite = invite(NOW.plusSeconds(60));
        when(repository.findWithLockByTokenHash(InviteService.hash("tok"))).thenReturn(Optional.of(invite));
        AppUser user = new AppUser("alex", "Alex", "x", Role.LEADER);
        when(userService.create("alex", "Alex", "password1", Role.LEADER)).thenReturn(user);

        service.accept("tok", "alex", null, "password1");

        assertThat(invite.getUsedBy()).isEqualTo("alex");
        assertThat(invite.isUsable(NOW)).isFalse();
    }

    @Test
    void expiredOrUsedInvitesAreRejected() {
        Invite expired = invite(NOW.minusSeconds(1));
        when(repository.findWithLockByTokenHash(InviteService.hash("old"))).thenReturn(Optional.of(expired));
        Invite used = invite(NOW.plusSeconds(60));
        used.markUsed("someone", NOW);
        when(repository.findWithLockByTokenHash(InviteService.hash("used"))).thenReturn(Optional.of(used));

        assertThatThrownBy(() -> service.accept("old", "a", null, "password1")).isInstanceOf(InviteException.class);
        assertThatThrownBy(() -> service.accept("used", "a", null, "password1")).isInstanceOf(InviteException.class);
        assertThatThrownBy(() -> service.accept("nope", "a", null, "password1")).isInstanceOf(InviteException.class);
        verify(userService, never()).create(any(), any(), any(), any());
    }

    private static Invite invite(Instant expiresAt) {
        return new Invite("hash", Role.LEADER, "Alex", "lead", NOW.minusSeconds(3600), expiresAt);
    }
}
