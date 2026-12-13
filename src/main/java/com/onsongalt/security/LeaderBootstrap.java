package com.onsongalt.security;

import com.onsongalt.user.AppUserRepository;
import com.onsongalt.user.Role;
import com.onsongalt.user.UserService;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.stereotype.Component;

import java.security.SecureRandom;
import java.util.Base64;

/** Creates the first leader account when the database has no users. */
@Component
class LeaderBootstrap implements ApplicationRunner {

    private static final Logger log = LoggerFactory.getLogger(LeaderBootstrap.class);

    private final AppUserRepository repository;
    private final UserService userService;
    private final BootstrapProperties properties;

    LeaderBootstrap(AppUserRepository repository, UserService userService, BootstrapProperties properties) {
        this.repository = repository;
        this.userService = userService;
        this.properties = properties;
    }

    @Override
    public void run(ApplicationArguments args) {
        if (repository.count() > 0) {
            return;
        }
        boolean generated = properties.password() == null || properties.password().isBlank();
        String password = generated ? randomPassword() : properties.password();
        userService.create(properties.username(), "Band leader", password, Role.LEADER);
        if (generated) {
            log.warn("Created leader '{}' with generated password: {}  (change it after first login)",
                    properties.username(), password);
        } else {
            log.info("Created leader '{}' from configuration", properties.username());
        }
    }

    private static String randomPassword() {
        byte[] bytes = new byte[12];
        new SecureRandom().nextBytes(bytes);
        return Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
    }
}
