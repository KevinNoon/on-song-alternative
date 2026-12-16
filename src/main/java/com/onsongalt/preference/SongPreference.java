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

    @Enumerated(EnumType.STRING)
    @Column(length = 8)
    private ChordOptions.Instrument instrument;

    @Enumerated(EnumType.STRING)
    @Column(name = "chord_position", length = 8)
    private ChordOptions.Position chordPosition;

    @Enumerated(EnumType.STRING)
    @Column(name = "chord_style", length = 8)
    private ChordOptions.Style chordStyle;

    @Enumerated(EnumType.STRING)
    @Column(name = "split_chord", length = 12)
    private ChordOptions.Split splitChord;

    protected SongPreference() {
        // for JPA
    }

    public SongPreference(long userId, long songId) {
        this.userId = userId;
        this.songId = songId;
    }

    public void update(Preferences preferences) {
        this.transpose = preferences.transpose();
        this.capo = preferences.capo();
        this.spelling = preferences.spelling();
        String notes = preferences.notes();
        this.notes = notes == null || notes.isBlank() ? null : notes.strip();
        ChordOptions chords = preferences.chords();
        this.instrument = chords.instrument();
        this.chordPosition = chords.position();
        this.chordStyle = chords.style();
        this.splitChord = chords.split();
    }

    public long getUserId() { return userId; }
    public long getSongId() { return songId; }
    public int getTranspose() { return transpose; }
    public int getCapo() { return capo; }
    public String getNotes() { return notes; }
    public Spelling getSpelling() { return spelling; }
    public ChordOptions getChords() { return new ChordOptions(instrument, chordPosition, chordStyle, splitChord); }
}
