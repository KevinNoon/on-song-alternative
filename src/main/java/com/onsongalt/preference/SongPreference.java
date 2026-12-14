package com.onsongalt.preference;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

/** One band member's personal settings for one song. Rows cascade-delete with the user or song. */
@Entity
@Table(name = "song_preference")
public class SongPreference {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "user_id", nullable = false, updatable = false)
    private long userId;

    @Column(name = "song_id", nullable = false, updatable = false)
    private long songId;

    @Column(nullable = false)
    private int transpose;

    @Column(nullable = false)
    private int capo;

    private String notes;

    @Enumerated(EnumType.STRING)
    @Column(length = 6)
    private Spelling spelling;

    protected SongPreference() {
        // for JPA
    }

    public SongPreference(long userId, long songId) {
        this.userId = userId;
        this.songId = songId;
    }

    public void update(int transpose, int capo, String notes, Spelling spelling) {
        this.transpose = transpose;
        this.spelling = spelling;
        this.capo = capo;
        this.notes = notes == null || notes.isBlank() ? null : notes.strip();
    }

    public long getUserId() { return userId; }
    public long getSongId() { return songId; }
    public int getTranspose() { return transpose; }
    public int getCapo() { return capo; }
    public String getNotes() { return notes; }
    public Spelling getSpelling() { return spelling; }
}
