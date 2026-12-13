package com.onsongalt.chordpro;

import com.onsongalt.chordpro.Line.Segment;

/** Serialises a {@link ChordSheet} back to ChordPro text, so imports from other layouts are stored uniformly. */
public final class ChordProWriter {

    public String write(ChordSheet sheet) {
        StringBuilder out = new StringBuilder();
        SongMetadata m = sheet.metadata();
        directive(out, "title", m.title());
        directive(out, "artist", m.artist());
        directive(out, "key", m.key());
        directive(out, "tempo", m.tempo());
        directive(out, "time", m.time());
        directive(out, "capo", m.capo());
        directive(out, "ccli", m.ccliNumber());
        directive(out, "copyright", m.copyright());

        for (Section section : sheet.sections()) {
            out.append('\n');
            if (section.label() != null) {
                out.append("{comment: ").append(section.label()).append("}\n");
            }
            boolean inTab = false;
            for (Line line : section.lines()) {
                if (line.kind() == Line.Kind.TAB && !inTab) {
                    out.append("{start_of_tab}\n");
                    inTab = true;
                } else if (line.kind() != Line.Kind.TAB && inTab) {
                    out.append("{end_of_tab}\n");
                    inTab = false;
                }
                switch (line.kind()) {
                    case COMMENT -> out.append("{comment: ").append(line.text()).append("}\n");
                    case TAB -> out.append(line.text()).append('\n');
                    case LYRICS -> out.append(lyrics(line).stripTrailing()).append('\n');
                }
            }
            if (inTab) {
                out.append("{end_of_tab}\n");
            }
        }
        return out.toString();
    }

    private static String lyrics(Line line) {
        StringBuilder sb = new StringBuilder();
        for (Segment seg : line.segments()) {
            if (seg.chord() != null) {
                sb.append('[').append(seg.chord()).append(']');
            }
            sb.append(seg.text());
        }
        return sb.toString();
    }

    private static void directive(StringBuilder out, String name, Object value) {
        if (value != null && !value.toString().isBlank()) {
            out.append('{').append(name).append(": ").append(value).append("}\n");
        }
    }
}
