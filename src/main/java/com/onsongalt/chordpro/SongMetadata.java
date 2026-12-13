package com.onsongalt.chordpro;

/**
 * Song-level metadata extracted from ChordPro directives or SongSelect footer lines.
 * Any field may be {@code null} when absent from the source.
 */
public record SongMetadata(
        String title,
        String artist,
        String key,
        Integer tempo,
        String time,
        Integer capo,
        String ccliNumber,
        String copyright) {
}
