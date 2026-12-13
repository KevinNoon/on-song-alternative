package com.onsongalt.chordpro;

import java.util.List;

/**
 * One rendered line. For {@link Kind#LYRICS} each segment is a chord (nullable) placed above the
 * lyric text that follows it; an empty segment list is a blank spacer. {@link Kind#COMMENT} and
 * {@link Kind#TAB} lines carry a single chord-less segment that must be rendered verbatim.
 */
public record Line(Kind kind, List<Segment> segments) {

    public enum Kind { LYRICS, COMMENT, TAB }

    public Line {
        segments = List.copyOf(segments);
    }

    public static Line lyrics(List<Segment> segments) {
        return new Line(Kind.LYRICS, segments);
    }

    public static Line comment(String text) {
        return new Line(Kind.COMMENT, List.of(new Segment(null, text)));
    }

    public static Line tab(String text) {
        return new Line(Kind.TAB, List.of(new Segment(null, text)));
    }

    public static Line blank() {
        return new Line(Kind.LYRICS, List.of());
    }

    public boolean isBlank() {
        return kind == Kind.LYRICS && segments.stream().allMatch(s -> s.chord() == null && s.text().isBlank());
    }

    public boolean hasChords() {
        return segments.stream().anyMatch(s -> s.chord() != null);
    }

    public String text() {
        StringBuilder sb = new StringBuilder();
        segments.forEach(s -> sb.append(s.text()));
        return sb.toString();
    }

    public record Segment(String chord, String text) {
        public Segment {
            text = text == null ? "" : text;
        }
    }
}
