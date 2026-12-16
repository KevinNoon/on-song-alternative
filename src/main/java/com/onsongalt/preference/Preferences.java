package com.onsongalt.preference;

import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.Size;

/**
 * Personal view settings for a song.
 *
 * @param transpose semitones relative to the song's written key, -11..11
 * @param capo      capo fret; chords are displayed as the shapes played with this capo
 * @param spelling  sharps or flats for keys with two names; null = automatic
 * @param chords    per-song chord display overrides; null fields fall back to the player's system settings
 */
public record Preferences(
        @Min(-11) @Max(11) int transpose,
        @Min(0) @Max(11) int capo,
        @Size(max = 4000) String notes,
        Spelling spelling,
        ChordOptions chords) {

    public static final Preferences DEFAULT = new Preferences(0, 0, null, null, ChordOptions.INHERIT);

    public Preferences {
        if (chords == null) chords = ChordOptions.INHERIT;
    }

    /** Starting point before a user changes anything: the capo written in the song, if any. */
    public static Preferences defaultsFor(com.onsongalt.song.Song song) {
        Integer capo = song.getCapo();
        return capo == null || capo < 0 || capo > 11 ? DEFAULT : new Preferences(0, capo, null, null, ChordOptions.INHERIT);
    }

    static Preferences of(SongPreference p) {
        return new Preferences(p.getTranspose(), p.getCapo(), p.getNotes(), p.getSpelling(), p.getChords());
    }
}
