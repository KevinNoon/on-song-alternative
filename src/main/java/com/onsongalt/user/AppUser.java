package com.onsongalt.user;

import com.onsongalt.preference.ChordOptions;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.PrePersist;
import jakarta.persistence.Table;

import java.time.Instant;

@Entity
@Table(name = "app_user")
public class AppUser {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(nullable = false, unique = true, updatable = false)
    private String username;

    @Column(name = "display_name", nullable = false)
    private String displayName;

    @Column(name = "password_hash", nullable = false)
    private String passwordHash;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false)
    private Role role;

    @Column(nullable = false)
    private boolean enabled = true;

    /** The transposing instrument this player reads for; null = concert pitch. Per-song settings can override it. */
    @Enumerated(EnumType.STRING)
    @Column(length = 8)
    private ChordOptions.Instrument instrument;

    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt;

    protected AppUser() {
        // for JPA
    }

    public AppUser(String username, String displayName, String passwordHash, Role role) {
        this.username = username;
        this.displayName = displayName;
        this.passwordHash = passwordHash;
        this.role = role;
    }

    @PrePersist
    void onCreate() {
        createdAt = Instant.now();
    }

    public void changeRole(Role role) {
        this.role = role;
    }

    public void rename(String displayName) {
        this.displayName = displayName;
    }

    public void changeInstrument(ChordOptions.Instrument instrument) {
        this.instrument = instrument == ChordOptions.Instrument.OFF ? null : instrument;
    }

    public void changePassword(String newHash) {
        this.passwordHash = newHash;
    }

    public Long getId() { return id; }
    public String getUsername() { return username; }
    public String getDisplayName() { return displayName; }
    public String getPasswordHash() { return passwordHash; }
    public Role getRole() { return role; }
    public boolean isEnabled() { return enabled; }
    public Instant getCreatedAt() { return createdAt; }
    public ChordOptions.Instrument getInstrument() { return instrument == null ? ChordOptions.Instrument.OFF : instrument; }
}
