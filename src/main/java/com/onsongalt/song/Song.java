package com.onsongalt.song;

import com.onsongalt.chordpro.SongMetadata;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.PrePersist;
import jakarta.persistence.PreUpdate;
import jakarta.persistence.Table;
import jakarta.persistence.Version;

import java.time.Instant;
import java.util.Locale;

/**
 * A song in the shared library. The ChordPro {@link #source} is the single source of truth;
 * the metadata columns are denormalised from it for search and duplicate detection.
 */
@Entity
@Table(name = "song")
public class Song {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(nullable = false)
    private String title;

    @Column(name = "search_title", nullable = false)
    private String searchTitle;

    private String artist;

    @Column(name = "musical_key")
    private String key;

    private Integer tempo;

    @Column(name = "time_signature")
    private String timeSignature;

    private Integer capo;

    @Column(name = "ccli_number", unique = true)
    private String ccliNumber;

    private String copyright;

    @Column(nullable = false, columnDefinition = "text")
    private String source;

    @Column(name = "created_by", nullable = false, updatable = false)
    private String createdBy;

    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt;

    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt;

    @Version
    private long version;

    protected Song() {
        // for JPA
    }

    public Song(String source, SongMetadata metadata, String createdBy) {
        this.createdBy = createdBy;
        apply(source, metadata);
    }

    /** Replaces the source and refreshes every derived column. */
    public final void apply(String source, SongMetadata metadata) {
        this.source = source;
        this.title = metadata.title();
        this.searchTitle = normalize(metadata.title());
        this.artist = metadata.artist();
        this.key = metadata.key();
        this.tempo = metadata.tempo();
        this.timeSignature = metadata.time();
        this.capo = metadata.capo();
        this.ccliNumber = metadata.ccliNumber();
        this.copyright = metadata.copyright();
    }

    /** Lower-case, accent- and punctuation-free form used for search and duplicate checks. */
    public static String normalize(String text) {
        if (text == null) return "";
        return java.text.Normalizer.normalize(text, java.text.Normalizer.Form.NFD)
                .replaceAll("\\p{M}", "")
                .toLowerCase(Locale.ROOT)
                .replaceAll("[^a-z0-9]+", " ")
                .trim();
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
    public String getTitle() { return title; }
    public String getSearchTitle() { return searchTitle; }
    public String getArtist() { return artist; }
    public String getKey() { return key; }
    public Integer getTempo() { return tempo; }
    public String getTimeSignature() { return timeSignature; }
    public Integer getCapo() { return capo; }
    public String getCcliNumber() { return ccliNumber; }
    public String getCopyright() { return copyright; }
    public String getSource() { return source; }
    public String getCreatedBy() { return createdBy; }
    public Instant getCreatedAt() { return createdAt; }
    public Instant getUpdatedAt() { return updatedAt; }
    public long getVersion() { return version; }
}
