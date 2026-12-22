package com.onsongalt.score;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

import java.time.Instant;
import java.util.Base64;

/** One uploaded score. Never changed after upload, so clients can cache it by id. Rows cascade-delete with the song. */
@Entity
@Table(name = "song_score")
public class SongScore {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "song_id", nullable = false, updatable = false)
    private long songId;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, updatable = false, length = 20)
    private ScoreKind kind;

    @Column(name = "musical_key", updatable = false, length = 20)
    private String key;

    @Column(updatable = false)
    private Integer fifths;

    @Column(name = "file_name", nullable = false, updatable = false)
    private String fileName;

    @Column(nullable = false, updatable = false, columnDefinition = "text")
    private String content;

    @Column(name = "created_by", nullable = false, updatable = false, length = 50)
    private String createdBy;

    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt;

    protected SongScore() {
        // for JPA
    }

    private SongScore(long songId, ScoreKind kind, String key, Integer fifths, String fileName, byte[] content,
                      String createdBy, Instant createdAt) {
        this.songId = songId;
        this.kind = kind;
        this.key = key;
        this.fifths = fifths;
        this.fileName = fileName;
        this.content = Base64.getEncoder().encodeToString(content);
        this.createdBy = createdBy;
        this.createdAt = createdAt;
    }

    static SongScore pdf(long songId, String key, String fileName, byte[] content, String createdBy, Instant now) {
        return new SongScore(songId, ScoreKind.PDF, key, null, fileName, content, createdBy, now);
    }

    static SongScore musicXml(long songId, int fifths, String fileName, byte[] content, String createdBy, Instant now) {
        return new SongScore(songId, ScoreKind.MUSICXML, null, fifths, fileName, content, createdBy, now);
    }

    public ScoreSummary summary() {
        return new ScoreSummary(id, kind, key, fifths, fileName);
    }

    public ScoreKind getKind() { return kind; }
    public byte[] getContent() { return Base64.getDecoder().decode(content); }
}
