package com.onsongalt.user;

import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;
import java.util.Locale;

@Service
@Transactional(readOnly = true)
public class UserService {

    private final AppUserRepository repository;
    private final PasswordEncoder passwordEncoder;

    public UserService(AppUserRepository repository, PasswordEncoder passwordEncoder) {
        this.repository = repository;
        this.passwordEncoder = passwordEncoder;
    }

    public List<AppUser> list() {
        return repository.findAll();
    }

    public AppUser byUsername(String username) {
        return repository.findByUsernameIgnoreCase(username)
                .orElseThrow(() -> new UserException("Unknown user " + username));
    }

    @Transactional
    public AppUser create(String username, String displayName, String rawPassword, Role role) {
        String normalized = username.strip().toLowerCase(Locale.ROOT);
        if (repository.existsByUsernameIgnoreCase(normalized)) {
            throw new UserException("Username '" + normalized + "' is taken");
        }
        String name = displayName == null || displayName.isBlank() ? normalized : displayName.strip();
        return repository.save(new AppUser(normalized, name, passwordEncoder.encode(rawPassword), role));
    }

    @Transactional
    public void changePassword(String username, String currentPassword, String newPassword) {
        AppUser user = byUsername(username);
        if (!passwordEncoder.matches(currentPassword, user.getPasswordHash())) {
            throw new UserException("Current password is incorrect");
        }
        user.changePassword(passwordEncoder.encode(newPassword));
    }

    @Transactional
    public void delete(long id, String requestedBy) {
        AppUser user = repository.findById(id).orElseThrow(() -> new UserException("User " + id + " not found"));
        if (user.getUsername().equalsIgnoreCase(requestedBy)) {
            throw new UserException("You cannot delete your own account");
        }
        if (user.getRole() == Role.LEADER && repository.countByRole(Role.LEADER) <= 1) {
            throw new UserException("At least one leader is required");
        }
        repository.delete(user);
    }
}
