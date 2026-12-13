package com.onsongalt.chordpro;

import com.onsongalt.chordpro.Line.Segment;

import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Parses ChordPro text, including the dialect produced by CCLI SongSelect downloads, into a
 * {@link ChordSheet}. Also tolerates plain "chords over lyrics" text and SongSelect lyric sheets.
 * <p>
 * Thread-safe and stateless; each call to {@link #parse(String)} uses its own working state.
 */
public final class ChordProParser {

    private static final Pattern DIRECTIVE =
            Pattern.compile("^\\{\\s*([A-Za-z_-]+)(?:\\s*[:\\s]\\s*(.*?))?\\s*}$");
    private static final Pattern INLINE_CHORD = Pattern.compile("\\[([^\\]]*)]");
    private static final Pattern PLAIN_HEADER = Pattern.compile(
            "^(?i)[\\[(]?(intro|verse|pre-?chorus|chorus|refrain|bridge|tag|instrumental|interlude|turnaround|outro|ending)"
                    + "(\\s*\\d+[a-z]?)?\\s*:?[\\])]?$");
    private static final Pattern CCLI_SONG =
            Pattern.compile("^(?i)CCLI\\s+Song\\s*(?:#|No\\.?|Number)?\\s*:?\\s*(\\d+)\\s*$");
    private static final Pattern FOOTER_NOISE = Pattern.compile(
            "^(?i)(CCLI\\s+Licen[cs]e.*|.*SongSelect.*Terms of Use.*|Note: Reproduction of this sheet.*|www\\.ccli\\.com.*)$");
    private static final Pattern COPYRIGHT = Pattern.compile("^(?i)(©|\\(c\\)|copyright\\b).*");
    private static final Pattern CHORD_TOKEN = Pattern.compile(
            "^\\(?[A-G][#b]?(?:maj|min|m|M|dim|aug|sus|add|\\+|°|ø)?\\d*(?:(?:sus|add|maj|b|#)\\d+)*"
                    + "(?:/[A-G][#b]?)?\\)?$|^N\\.?C\\.?$|^\\|+:?$|^:?\\|+$|^x\\d+$|^-$|^\\*+$|^/+$");

    private static final Pattern KEY_OF_CHORD = Pattern.compile("^([A-G][#b]?)(m(?!aj))?");

    public ChordSheet parse(String source) {
        if (source == null || source.isBlank()) {
            throw new ChordProParseException("Song is empty");
        }
        return new Run(source).parse();
    }

    /** Returns true when every whitespace-separated token looks like a chord (and at least one is a real chord). */
    public static boolean isChordLine(String line) {
        String trimmed = line.trim();
        if (trimmed.isEmpty() || trimmed.contains("[") || trimmed.startsWith("{")) {
            return false;
        }
        boolean sawChord = false;
        for (String token : trimmed.split("\\s+")) {
            if (!CHORD_TOKEN.matcher(token).matches()) {
                return false;
            }
            sawChord |= Character.isUpperCase(token.replace("(", "").charAt(0)) && token.charAt(0) != 'N';
        }
        return sawChord;
    }

    /** Working state for one parse. */
    private static final class Run {
        private final List<String> lines;
        private final boolean hasDirectives;
        private final List<Section> sections = new ArrayList<>();

        private String title, artist, key, time, ccli, copyright;
        private Integer tempo, capo;

        private SectionType currentType = SectionType.OTHER;
        private String currentLabel;
        private List<Line> currentLines = new ArrayList<>();
        private boolean rawMode;
        private boolean inFooter;

        Run(String source) {
            String normalized = source.startsWith("﻿") ? source.substring(1) : source;
            this.lines = normalized.replace("\r\n", "\n").replace('\r', '\n').lines().toList();
            this.hasDirectives = lines.stream().anyMatch(l -> DIRECTIVE.matcher(l.trim()).matches());
        }

        ChordSheet parse() {
            int i = 0;
            if (!hasDirectives) {
                i = consumePlainTitle();
            }
            for (; i < lines.size(); i++) {
                String raw = stripTrailing(lines.get(i));
                String trimmed = raw.trim();

                if (rawMode) {
                    if (isEndDirective(trimmed)) {
                        rawMode = false;
                        startSection(SectionType.OTHER, null);
                    } else {
                        currentLines.add(Line.tab(raw));
                    }
                    continue;
                }
                if (trimmed.startsWith("#")) {
                    continue;
                }
                Matcher directive = DIRECTIVE.matcher(trimmed);
                if (directive.matches()) {
                    handleDirective(directive.group(1).toLowerCase(Locale.ROOT), directive.group(2));
                    continue;
                }
                if (handleFooter(trimmed)) {
                    continue;
                }
                if (PLAIN_HEADER.matcher(trimmed).matches()) {
                    String label = trimmed.replaceAll("^[\\[(]|[\\])]$", "").replaceAll(":$", "").strip();
                    startSection(SectionType.fromLabel(label), label);
                    continue;
                }
                if (trimmed.isEmpty()) {
                    addBlank();
                    continue;
                }
                if (isChordLine(raw)) {
                    String next = i + 1 < lines.size() ? stripTrailing(lines.get(i + 1)) : null;
                    if (next != null && isLyricText(next)) {
                        currentLines.add(mergeChordsOverLyrics(raw, next));
                        i++;
                    } else {
                        currentLines.add(mergeChordsOverLyrics(raw, ""));
                    }
                    continue;
                }
                currentLines.add(parseInline(raw));
            }
            flush();
            List<Section> result = hasDirectives ? sections : labelPlainParagraphs(sections);
            if (key == null && !hasDirectives) {
                key = guessKey(result);
            }
            return new ChordSheet(new SongMetadata(title, artist, key, tempo, time, capo, ccli, copyright), result);
        }

        /**
         * Plain chord sheets often separate verses with blank lines and no headings.
         * When a sheet has no headings at all, each paragraph becomes "Verse 1", "Verse 2", ...
         */
        private static List<Section> labelPlainParagraphs(List<Section> parsed) {
            if (parsed.size() != 1 || parsed.getFirst().label() != null) {
                return parsed;
            }
            List<List<Line>> paragraphs = new ArrayList<>();
            List<Line> current = new ArrayList<>();
            for (Line line : parsed.getFirst().lines()) {
                if (line.isBlank()) {
                    if (!current.isEmpty()) paragraphs.add(current);
                    current = new ArrayList<>();
                } else {
                    current.add(line);
                }
            }
            if (!current.isEmpty()) paragraphs.add(current);
            if (paragraphs.size() < 2) {
                return parsed;
            }
            List<Section> labelled = new ArrayList<>();
            for (int n = 0; n < paragraphs.size(); n++) {
                labelled.add(new Section(SectionType.VERSE, "Verse " + (n + 1), paragraphs.get(n)));
            }
            return labelled;
        }

        /** Best guess for plain sheets: the first chord of the song is almost always the key. */
        private static String guessKey(List<Section> parsed) {
            return parsed.stream()
                    .flatMap(sec -> sec.lines().stream())
                    .flatMap(l -> l.segments().stream())
                    .map(Segment::chord)
                    .filter(c -> c != null)
                    .map(c -> KEY_OF_CHORD.matcher(c.replace("(", "")))
                    .filter(Matcher::find)
                    .map(m -> m.group(1) + (m.group(2) != null ? "m" : ""))
                    .findFirst()
                    .orElse(null);
        }

        /** Plain-text sheets (no directives) use the first non-blank line as the title. */
        private int consumePlainTitle() {
            for (int i = 0; i < lines.size(); i++) {
                String t = lines.get(i).trim();
                if (t.isEmpty()) continue;
                if (PLAIN_HEADER.matcher(t).matches() || isChordLine(t) || t.contains("[")) {
                    return i;
                }
                title = t;
                return i + 1;
            }
            return lines.size();
        }

        private void handleDirective(String name, String value) {
            String v = value == null ? null : value.trim();
            switch (name) {
                case "title", "t" -> title = v;
                case "subtitle", "st", "artist", "composer" -> artist = artist == null ? v : artist;
                case "key" -> key = v;
                case "tempo" -> tempo = parseInt(v);
                case "time" -> time = v;
                case "capo" -> capo = parseInt(v);
                case "ccli" -> ccli = digitsOrNull(v);
                case "copyright" -> copyright = v;
                case "meta" -> handleMeta(v);
                case "comment", "c", "comment_italic", "ci", "comment_box", "cb", "highlight" -> handleComment(v);
                case "start_of_chorus", "soc" -> startSection(SectionType.CHORUS, labelOr(v, "Chorus"));
                case "start_of_verse", "sov" -> startSection(SectionType.VERSE, labelOr(v, "Verse"));
                case "start_of_bridge", "sob" -> startSection(SectionType.BRIDGE, labelOr(v, "Bridge"));
                case "start_of_tab", "sot", "start_of_grid", "sog" -> {
                    startSection(SectionType.OTHER, v);
                    rawMode = true;
                }
                default -> {
                    if (name.startsWith("start_of_")) {
                        String label = labelOr(v, capitalize(name.substring("start_of_".length())));
                        startSection(SectionType.fromLabel(label), label);
                    } else if (name.startsWith("end_of_") || name.matches("eo[cvbtg]")) {
                        startSection(SectionType.OTHER, null);
                    }
                    // Formatting directives (fonts, columns, page breaks) are irrelevant to the model.
                }
            }
        }

        private void handleMeta(String v) {
            if (v == null) return;
            String[] parts = v.split("\\s+", 2);
            if (parts.length == 2) {
                handleDirective(parts[0].toLowerCase(Locale.ROOT), parts[1]);
            }
        }

        private void handleComment(String v) {
            if (v == null || v.isBlank()) return;
            if (SectionType.fromLabel(v) != SectionType.OTHER) {
                startSection(SectionType.fromLabel(v), v);
            } else {
                currentLines.add(Line.comment(v));
            }
        }

        /** Recognises SongSelect footer lines. Returns true when the line was consumed. */
        private boolean handleFooter(String trimmed) {
            Matcher ccliMatcher = CCLI_SONG.matcher(trimmed);
            if (ccliMatcher.matches()) {
                ccli = ccliMatcher.group(1);
                inFooter = true;
                return true;
            }
            if (FOOTER_NOISE.matcher(trimmed).matches()) {
                return true;
            }
            if (COPYRIGHT.matcher(trimmed).matches()) {
                copyright = copyright == null ? trimmed : copyright;
                return true;
            }
            if (inFooter) {
                if (!trimmed.isEmpty() && artist == null) {
                    artist = trimmed;
                }
                return true;
            }
            return false;
        }

        private boolean isLyricText(String line) {
            String t = line.trim();
            return !t.isEmpty() && !t.startsWith("{") && !t.startsWith("#") && !t.contains("[") && !isChordLine(line)
                    && !PLAIN_HEADER.matcher(t).matches() && !CCLI_SONG.matcher(t).matches();
        }

        private void startSection(SectionType type, String label) {
            flush();
            currentType = type;
            currentLabel = label;
        }

        private void addBlank() {
            if (!currentLines.isEmpty() && !currentLines.getLast().isBlank()) {
                currentLines.add(Line.blank());
            }
        }

        private void flush() {
            while (!currentLines.isEmpty() && currentLines.getLast().isBlank()) {
                currentLines.removeLast();
            }
            if (!currentLines.isEmpty()) {
                sections.add(new Section(currentType, currentLabel, currentLines));
            }
            currentLines = new ArrayList<>();
            currentType = SectionType.OTHER;
            currentLabel = null;
        }

        private static boolean isEndDirective(String trimmed) {
            Matcher m = DIRECTIVE.matcher(trimmed);
            if (!m.matches()) return false;
            String name = m.group(1).toLowerCase(Locale.ROOT);
            return name.startsWith("end_of_") || name.matches("eo[tg]");
        }
    }

    static Line parseInline(String raw) {
        List<Segment> segments = new ArrayList<>();
        Matcher m = INLINE_CHORD.matcher(raw);
        int last = 0;
        String pendingChord = null;
        while (m.find()) {
            String text = raw.substring(last, m.start());
            if (pendingChord != null || !text.isEmpty()) {
                segments.add(new Segment(pendingChord, text));
            }
            String chord = m.group(1).trim();
            pendingChord = chord.isEmpty() ? null : chord;
            last = m.end();
        }
        String tail = raw.substring(last);
        if (pendingChord != null || !tail.isEmpty()) {
            segments.add(new Segment(pendingChord, tail));
        }
        return Line.lyrics(segments);
    }

    /** Aligns a chord line with the lyric line beneath it by column position. */
    static Line mergeChordsOverLyrics(String chordLine, String lyricLine) {
        List<int[]> positions = new ArrayList<>(); // [start, end) of each chord token
        Matcher m = Pattern.compile("\\S+").matcher(chordLine);
        while (m.find()) {
            positions.add(new int[]{m.start(), m.end()});
        }
        int needed = positions.getLast()[1];
        String lyric = lyricLine.length() >= needed ? lyricLine : lyricLine + " ".repeat(needed - lyricLine.length());

        List<Segment> segments = new ArrayList<>();
        int firstStart = positions.getFirst()[0];
        if (firstStart > 0 && !lyric.substring(0, firstStart).isBlank()) {
            segments.add(new Segment(null, lyric.substring(0, firstStart)));
        }
        for (int i = 0; i < positions.size(); i++) {
            int start = i == 0 && segments.isEmpty() ? 0 : positions.get(i)[0];
            int end = i + 1 < positions.size() ? positions.get(i + 1)[0] : lyric.length();
            String chord = chordLine.substring(positions.get(i)[0], positions.get(i)[1]);
            String text = lyric.substring(start, end);
            segments.add(new Segment(chord, i + 1 == positions.size() ? text.stripTrailing() : text));
        }
        return Line.lyrics(segments);
    }

    private static String stripTrailing(String s) {
        return s.stripTrailing();
    }

    private static Integer parseInt(String v) {
        if (v == null) return null;
        Matcher m = Pattern.compile("\\d+").matcher(v);
        return m.find() ? Integer.valueOf(m.group()) : null;
    }

    private static String digitsOrNull(String v) {
        if (v == null) return null;
        String digits = v.replaceAll("\\D", "");
        return digits.isEmpty() ? null : digits;
    }

    private static String labelOr(String v, String fallback) {
        return v == null || v.isBlank() ? fallback : v;
    }

    private static String capitalize(String s) {
        return s.isEmpty() ? s : Character.toUpperCase(s.charAt(0)) + s.substring(1).replace('_', ' ');
    }
}
