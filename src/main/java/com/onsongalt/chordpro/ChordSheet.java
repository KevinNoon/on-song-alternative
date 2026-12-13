package com.onsongalt.chordpro;

import java.util.List;

/** Parsed, render-ready representation of a song. Immutable. */
public record ChordSheet(SongMetadata metadata, List<Section> sections) {

    public ChordSheet {
        sections = List.copyOf(sections);
    }

    public boolean hasChords() {
        return sections.stream().anyMatch(Section::hasChords);
    }
}
