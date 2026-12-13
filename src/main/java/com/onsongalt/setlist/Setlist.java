package com.onsongalt.setlist;

import jakarta.persistence.CascadeType;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.OneToMany;
import jakarta.persistence.OrderBy;
import jakarta.persistence.PrePersist;
import jakarta.persistence.PreUpdate;
import jakarta.persistence.Table;
import jakarta.persistence.Version;

import java.time.Instant;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;

/** An ordered list of songs for a gig or rehearsal, shared by the whole band. */
@Entity
@Table(name = "setlist")
public class Setlist {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(nullable = false)
    private String name;

    @Column(name = "event_date")
    private LocalDate eventDate;

    private String notes;

    @Column(name = "created_by", nullable = false, updatable = false)
    private String createdBy;

    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt;

    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt;

    @Version
    private long version;

    @OneToMany(mappedBy = "setlist", cascade = CascadeType.ALL, orphanRemoval = true)
    @OrderBy("position")
    private List<SetlistItem> items = new ArrayList<>();

    protected Setlist() {
        // for JPA
    }

    public Setlist(String name, LocalDate eventDate, String notes, String createdBy) {
        this.createdBy = createdBy;
        describe(name, eventDate, notes);
    }

    public final void describe(String name, LocalDate eventDate, String notes) {
        this.name = name.strip();
        this.eventDate = eventDate;
        this.notes = notes == null || notes.isBlank() ? null : notes.strip();
    }

    /** Replaces the running order. Positions are reassigned 0..n-1 in list order. */
    public void replaceItems(List<ItemSpec> specs) {
        items.clear();
        for (int i = 0; i < specs.size(); i++) {
            ItemSpec spec = specs.get(i);
            items.add(new SetlistItem(this, spec.songId(), i, spec.transpose(), spec.notes()));
        }
        touch();
    }

    /** Marks the setlist itself dirty so its version is bumped even when only the items changed. */
    private void touch() {
        updatedAt = Instant.now();
    }

    public record ItemSpec(long songId, int transpose, String notes) {
    }

    @PrePersist
    void onCreate() {
        createdAt = updatedAt = Instant.now();
    }

    @PreUpdate
    void onUpdate() {
        updatedAt = Instant.now();
    }

    public Long getId() { return id; }
    public String getName() { return name; }
    public LocalDate getEventDate() { return eventDate; }
    public String getNotes() { return notes; }
    public String getCreatedBy() { return createdBy; }
    public Instant getUpdatedAt() { return updatedAt; }
    public long getVersion() { return version; }
    public List<SetlistItem> getItems() { return Collections.unmodifiableList(items); }
}
