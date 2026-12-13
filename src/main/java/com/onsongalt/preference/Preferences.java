package com.onsongalt.preference;

import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.Size;

/**
 * Personal view settings for a song.
 *
 * @param transpose semitones relative to the song's written key, -11..11
 * @param capo      capo fret; chords are displayed as the shapes played with this capo
 */
public record Preferences(
        @Min(-11) @Max(11) int transpose,
        @Min(0) @Max(11) int capo,
        @Size(max = 4000) String notes) {

    public static final Preferences DEFAULT = new Preferences(0, 0, null);

    static Preferences of(SongPreference p) {
        return new Preferences(p.getTranspose(), p.getCapo(), p.getNotes());
    }
}
