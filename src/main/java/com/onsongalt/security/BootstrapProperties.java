package com.onsongalt.security;

import org.springframework.boot.context.properties.ConfigurationProperties;

/** First-run leader account. If the password is blank a random one is generated and logged once. */
@ConfigurationProperties("chordbook.bootstrap")
public record BootstrapProperties(String username, String password) {
    public BootstrapProperties {
        username = username == null || username.isBlank() ? "admin" : username;
    }
}
