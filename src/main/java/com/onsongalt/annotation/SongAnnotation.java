package com.onsongalt.annotation;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

import java.time.Instant;

/** One band member's drawings and notes over one song's chart. Rows cascade-delete with the user or song. */
@Entity
@Table(name = "song_annotation")
public class SongAnnotation {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "user_id", nullable = false, updatable = false)
    private long userId;

    @Column(name = "song_id", nullable = false, updatable = false)
    private long songId;

    /** Opaque JSON drawn by the browser: strokes, highlights and text boxes. */
    @Column(nullable = false, length = AnnotationService.MAX_LENGTH)
    private String data;

    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt;

    protected SongAnnotation() {
        // for JPA
    }

    public SongAnnotation(long userId, long songId) {
        this.userId = userId;
        this.songId = songId;
    }

    void update(String data, Instant now) {
        this.data = data;
        this.updatedAt = now;
    }

    public String getData() { return data; }
    public Instant getUpdatedAt() { return updatedAt; }
}
