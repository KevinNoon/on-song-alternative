package com.onsongalt.importer.pdf;

import org.apache.pdfbox.Loader;
import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.pdmodel.font.PDFont;
import org.apache.pdfbox.pdmodel.font.PDFontDescriptor;
import org.apache.pdfbox.text.PDFTextStripper;
import org.apache.pdfbox.text.TextPosition;

import java.io.IOException;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;

/**
 * Turns a PDF of chord sheets ("chords on the line above the lyrics") into plain text per song,
 * keeping each chord in the column of the syllable beneath it.
 * <p>
 * Plain PDF text extraction collapses spacing, which moves chords. Instead every glyph's x-coordinate is
 * mapped to a character column using the width of the lyric (body) font, so chords line up even when they
 * are printed in a different, proportional font. Songs are split at title lines: text that is larger than
 * the body text, or bold and not a line of chords.
 */
public class PdfSongExtractor {

    static final int MAX_PAGES = 500;
    private static final float TITLE_SIZE_RATIO = 1.15f;

    /** Raw text of one song, suitable for {@code ChordProParser} (title on the first line). */
    public record ExtractedSong(String title, String text, int page) {
    }

    record Glyph(String text, float x, float y, float width, float size, boolean bold, int page) {
    }

    record TextLine(List<Glyph> glyphs, int page, float y, float size, boolean bold) {
        String plain() {
            StringBuilder sb = new StringBuilder();
            Glyph prev = null;
            for (Glyph g : glyphs) {
                if (prev != null && g.x() - (prev.x() + prev.width()) > prev.width() * 0.3f && !sb.toString().endsWith(" ")) {
                    sb.append(' ');
                }
                sb.append(g.text());
                prev = g;
            }
            return sb.toString().strip();
        }
    }

    public List<ExtractedSong> extract(byte[] pdf) throws IOException {
        try (PDDocument document = Loader.loadPDF(pdf)) {
            if (document.getNumberOfPages() > MAX_PAGES) {
                throw new IOException("PDF has more than " + MAX_PAGES + " pages");
            }
            return split(lines(glyphs(document)));
        }
    }

    // ---------- 1. glyphs ----------

    private static List<Glyph> glyphs(PDDocument document) throws IOException {
        List<Glyph> glyphs = new ArrayList<>();
        PDFTextStripper stripper = new PDFTextStripper() {
            @Override
            protected void writeString(String text, List<TextPosition> positions) {
                for (TextPosition p : positions) {
                    String unicode = p.getUnicode();
                    if (unicode == null || unicode.isBlank()) continue;
                    glyphs.add(new Glyph(unicode, p.getXDirAdj(), p.getYDirAdj(), p.getWidthDirAdj(),
                            p.getFontSizeInPt(), isBold(p.getFont()), getCurrentPageNo()));
                }
            }
        };
        stripper.setSortByPosition(true);
        stripper.getText(document);
        return glyphs;
    }

    private static boolean isBold(PDFont font) {
        if (font == null) return false;
        String name = font.getName() == null ? "" : font.getName().toLowerCase(Locale.ROOT);
        if (name.contains("bold") || name.contains("black") || name.contains("heavy")) return true;
        PDFontDescriptor d = font.getFontDescriptor();
        return d != null && (d.isForceBold() || d.getFontWeight() >= 600);
    }

    // ---------- 2. lines ----------

    static List<TextLine> lines(List<Glyph> glyphs) {
        List<Glyph> sorted = new ArrayList<>(glyphs);
        sorted.sort(Comparator.comparingInt(Glyph::page).thenComparing(Glyph::y).thenComparing(Glyph::x));
        List<TextLine> lines = new ArrayList<>();
        List<Glyph> current = new ArrayList<>();
        for (Glyph g : sorted) {
            if (!current.isEmpty()) {
                Glyph first = current.getFirst();
                if (g.page() != first.page() || Math.abs(g.y() - first.y()) > Math.max(first.size(), g.size()) * 0.45f) {
                    lines.add(toLine(current));
                    current = new ArrayList<>();
                }
            }
            current.add(g);
        }
        if (!current.isEmpty()) lines.add(toLine(current));
        return lines;
    }

    private static TextLine toLine(List<Glyph> glyphs) {
        glyphs.sort(Comparator.comparing(Glyph::x));
        float size = (float) glyphs.stream().mapToDouble(Glyph::size).max().orElse(0);
        long bold = glyphs.stream().filter(Glyph::bold).count();
        float y = (float) glyphs.stream().mapToDouble(Glyph::y).average().orElse(0);
        return new TextLine(List.copyOf(glyphs), glyphs.getFirst().page(), y, size, bold * 2 > glyphs.size());
    }

    // ---------- 3. songs ----------

    private List<ExtractedSong> split(List<TextLine> lines) {
        List<TextLine> content = lines.stream().filter(l -> !isPageNumber(l.plain())).toList();
        if (content.isEmpty()) return List.of();

        Metrics m = metrics(content);
        List<ExtractedSong> songs = new ArrayList<>();
        StringBuilder text = null;
        String title = null;
        int page = 0;
        TextLine previous = null;

        for (TextLine line : content) {
            if (isTitle(line, m)) {
                if (text != null) songs.add(new ExtractedSong(title, text.toString(), page));
                title = line.plain();
                page = line.page();
                text = new StringBuilder(title).append("\n\n");
                previous = null;
                continue;
            }
            if (text == null) { // text before the first title
                title = "Untitled";
                page = line.page();
                text = new StringBuilder(title).append("\n\n");
            }
            if (previous != null && previous.page() == line.page()) {
                int blanks = Math.min(3, Math.round((line.y() - previous.y()) / m.lineSpacing()) - 1);
                text.append("\n".repeat(Math.max(0, blanks)));
            }
            text.append(columns(line, m)).append('\n');
            previous = line;
        }
        if (text != null) songs.add(new ExtractedSong(title, text.toString(), page));
        // Drop fragments with no real body, e.g. a trailing "Click to play videos" line.
        return songs.stream().filter(s -> s.text().lines().skip(1).filter(l -> !l.isBlank()).count() >= 2).toList();
    }

    private static boolean isPageNumber(String plain) {
        return plain.matches("(?i)(page\\s*)?\\d{1,4}(\\s*(of|/)\\s*\\d{1,4})?");
    }

    private static boolean isTitle(TextLine line, Metrics m) {
        String plain = line.plain();
        if (plain.isEmpty() || looksLikeChords(plain)) return false;
        return line.size() >= m.bodySize() * TITLE_SIZE_RATIO || line.bold();
    }

    private static boolean looksLikeChords(String plain) {
        return com.onsongalt.chordpro.ChordProParser.isChordLine(plain);
    }

    /**
     * Places each word at the character column matching its x-coordinate in the body font. Letters within a
     * word are kept together, so a chord in a proportional font is never split by rounding.
     */
    private static String columns(TextLine line, Metrics m) {
        StringBuilder sb = new StringBuilder();
        Glyph prev = null;
        for (Glyph g : line.glyphs()) {
            boolean newWord = prev == null || g.x() - (prev.x() + prev.width()) > m.charWidth() * 0.3f;
            if (newWord) {
                int col = Math.max(0, Math.round((g.x() - m.leftMargin()) / m.charWidth()));
                int min = sb.isEmpty() ? 0 : sb.length() + 1; // never overwrite, always keep a gap between words
                sb.append(" ".repeat(Math.max(col, min) - sb.length()));
            }
            sb.append(g.text());
            prev = g;
        }
        return sb.toString().stripTrailing();
    }

    record Metrics(float bodySize, float charWidth, float leftMargin, float lineSpacing) {
    }

    /** Body font = the most common glyph size among non-bold text; its median glyph width is one column. */
    private static Metrics metrics(List<TextLine> lines) {
        Map<Float, Integer> sizes = new HashMap<>();
        List<Glyph> body = new ArrayList<>();
        for (TextLine l : lines) for (Glyph g : l.glyphs()) if (!g.bold()) { sizes.merge(g.size(), 1, Integer::sum); body.add(g); }
        if (body.isEmpty()) for (TextLine l : lines) body.addAll(l.glyphs());
        float bodySize = sizes.isEmpty() ? body.getFirst().size()
                : sizes.entrySet().stream().max(Map.Entry.comparingByValue()).orElseThrow().getKey();
        List<Glyph> bodyGlyphs = body.stream().filter(g -> Math.abs(g.size() - bodySize) < 0.01f).toList();
        float charWidth = median(bodyGlyphs.stream().map(Glyph::width).filter(w -> w > 0).toList(), bodySize * 0.6f);
        float leftMargin = (float) bodyGlyphs.stream().mapToDouble(Glyph::x).min().orElse(0);

        List<Float> gaps = new ArrayList<>();
        for (int i = 1; i < lines.size(); i++) {
            TextLine a = lines.get(i - 1), b = lines.get(i);
            if (a.page() == b.page() && b.y() > a.y()) gaps.add(b.y() - a.y());
        }
        float lineSpacing = median(gaps, bodySize * 1.2f);
        return new Metrics(bodySize, charWidth, leftMargin, lineSpacing);
    }

    private static float median(List<Float> values, float fallback) {
        if (values.isEmpty()) return fallback;
        List<Float> sorted = values.stream().sorted().toList();
        return sorted.get(sorted.size() / 2);
    }
}
