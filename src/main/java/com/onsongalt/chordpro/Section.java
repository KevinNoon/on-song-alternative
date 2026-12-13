package com.onsongalt.chordpro;

import java.util.List;

/** A labelled block of lines, e.g. "Verse 1" or "Chorus". Label may be null for unlabelled text. */
public record Section(SectionType type, String label, List<Line> lines) {

    public Section {
        lines = List.copyOf(lines);
    }

    public boolean hasChords() {
        return lines.stream().anyMatch(Line::hasChords);
    }
}
