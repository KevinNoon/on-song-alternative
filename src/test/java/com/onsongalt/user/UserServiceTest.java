package com.onsongalt.user;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.security.crypto.factory.PasswordEncoderFactories;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.util.ReflectionTestUtils;

import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class UserServiceTest {

    @Mock
    private AppUserRepository repository;

    private final PasswordEncoder encoder = PasswordEncoderFactories.createDelegatingPasswordEncoder();
    private UserService service;

    @BeforeEach
    void setUp() {
        service = new UserService(repository, encoder);
    }

    @Test
    void createNormalisesUsernameAndHashesPassword() {
        when(repository.save(any(AppUser.class))).thenAnswer(inv -> inv.getArgument(0));

        AppUser user = service.create("  Bass.Player ", null, "secret-123", Role.MEMBER);

        assertThat(user.getUsername()).isEqualTo("bass.player");
        assertThat(user.getDisplayName()).isEqualTo("bass.player");
        assertThat(encoder.matches("secret-123", user.getPasswordHash())).isTrue();
    }

    @Test
    void rejectsTakenUsername() {
        when(repository.existsByUsernameIgnoreCase("kevin")).thenReturn(true);

        assertThatThrownBy(() -> service.create("Kevin", null, "secret-123", Role.MEMBER))
                .isInstanceOf(UserException.class);
        verify(repository, never()).save(any());
    }

    @Test
    void changePasswordRequiresCurrentPassword() {
        AppUser user = new AppUser("kevin", "Kevin", encoder.encode("old-pass"), Role.LEADER);
        when(repository.findByUsernameIgnoreCase("kevin")).thenReturn(Optional.of(user));

        assertThatThrownBy(() -> service.changePassword("kevin", "wrong", "new-pass-1"))
                .isInstanceOf(UserException.class);

        service.changePassword("kevin", "old-pass", "new-pass-1");
        assertThat(encoder.matches("new-pass-1", user.getPasswordHash())).isTrue();
    }

    @Test
    void cannotDeleteSelfOrLastLeader() {
        AppUser leader = withId(new AppUser("lead", "Lead", "x", Role.LEADER), 1L);
        when(repository.findById(1L)).thenReturn(Optional.of(leader));

        assertThatThrownBy(() -> service.delete(1L, "lead")).hasMessageContaining("own account");

        when(repository.countByRole(Role.LEADER)).thenReturn(1L);
        assertThatThrownBy(() -> service.delete(1L, "someone")).hasMessageContaining("leader");
        verify(repository, never()).delete(any());
    }

    private static AppUser withId(AppUser user, long id) {
        ReflectionTestUtils.setField(user, "id", id);
        return user;
    }

    @Test
    void updateChangesRoleButNeverDemotesLastLeaderOrSelf() {
        AppUser member = withId(new AppUser("bass", "Bass", "x", Role.MEMBER), 2L);
        AppUser leader = withId(new AppUser("lead", "Lead", "x", Role.LEADER), 1L);
        when(repository.findById(2L)).thenReturn(Optional.of(member));
        when(repository.findById(1L)).thenReturn(Optional.of(leader));

        service.update(2L, "Bass Player", Role.LEADER, "lead");
        assertThat(member.getRole()).isEqualTo(Role.LEADER);
        assertThat(member.getDisplayName()).isEqualTo("Bass Player");

        assertThatThrownBy(() -> service.update(1L, null, Role.MEMBER, "lead")).hasMessageContaining("own role");
        when(repository.countByRole(Role.LEADER)).thenReturn(1L);
        assertThatThrownBy(() -> service.update(1L, null, Role.MEMBER, "other")).hasMessageContaining("leader");
    }

    @Test
    void leaderCanResetAPassword() {
        AppUser member = withId(new AppUser("bass", "Bass", encoder.encode("forgotten"), Role.MEMBER), 2L);
        when(repository.findById(2L)).thenReturn(Optional.of(member));

        service.resetPassword(2L, "brand-new-pass");

        assertThat(encoder.matches("brand-new-pass", member.getPasswordHash())).isTrue();
    }
}
