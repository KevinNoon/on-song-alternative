package com.onsongalt.importer.pdf;

import com.onsongalt.chordpro.ChordProParser;
import com.onsongalt.chordpro.ChordSheet;
import com.onsongalt.chordpro.Line;
import com.onsongalt.chordpro.Line.Segment;
import com.onsongalt.importer.pdf.PdfSongExtractor.ExtractedSong;
import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.pdmodel.PDPage;
import org.apache.pdfbox.pdmodel.PDPageContentStream;
import org.apache.pdfbox.pdmodel.common.PDRectangle;
import org.apache.pdfbox.pdmodel.font.PDType1Font;
import org.apache.pdfbox.pdmodel.font.Standard14Fonts.FontName;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/**
 * Builds a PDF shaped like a typical hymn book printout: bold Courier titles, Helvetica Bold chords
 * (a proportional font) above Courier lyrics, two songs per file, one running onto a second page.
 */
class PdfSongExtractorTest {

    private static final float MARGIN = 50;
    private static final float LYRIC_SIZE = 12;
    private static final float COL = LYRIC_SIZE * 0.6f; // Courier advance width

    private static List<ExtractedSong> songs;

    @BeforeAll
    static void extract() throws IOException {
        songs = new PdfSongExtractor().extract(hymnBook());
    }

    @Test
    void splitsAtTitlesAcrossPages() {
        assertThat(songs).extracting(ExtractedSong::title, ExtractedSong::page)
                .containsExactly(
                        org.assertj.core.groups.Tuple.tuple("O little town of Bethlehem", 1),
                        org.assertj.core.groups.Tuple.tuple("Amazing Grace", 1));
    }

    @Test
    void chordsLandOnTheRightSyllables() {
        ChordSheet sheet = new ChordProParser().parse(songs.getFirst().text());

        assertThat(sheet.metadata().title()).isEqualTo("O little town of Bethlehem");
        assertThat(sheet.metadata().key()).isEqualTo("G");
        Line second = sheet.sections().getFirst().lines().get(1);
        assertThat(second.segments()).containsExactly(
                new Segment(null, "how st"),
                new Segment("C", "ill we "),
                new Segment("D", "see thee l"),
                new Segment("G", "ie"));
    }

    @Test
    void blankGapsBecomeVersesAndPageNumbersAreDropped() {
        ChordSheet first = new ChordProParser().parse(songs.getFirst().text());
        assertThat(first.sections()).extracting(s -> s.label()).containsExactly("Verse 1", "Verse 2");

        ChordSheet second = new ChordProParser().parse(songs.get(1).text());
        assertThat(second.sections().stream().flatMap(s -> s.lines().stream()).map(Line::text))
                .contains("That saved a wretch like me", "Was blind but now I see")
                .noneMatch(t -> t.strip().matches("\\d+"));
        Line multiChord = second.sections().getFirst().lines().getFirst();
        assertThat(multiChord.segments()).extracting(Segment::chord).containsExactly(null, "G", "G7", "C", "G");
    }

    @Test
    void rejectsNonPdf() {
        assertThatThrownBy(() -> new PdfSongExtractor().extract("not a pdf".getBytes()))
                .isInstanceOf(IOException.class);
    }

    // ---------- fixture ----------

    static byte[] hymnBook() throws IOException {
        try (PDDocument doc = new PDDocument(); ByteArrayOutputStream out = new ByteArrayOutputStream()) {
            Writer w = new Writer(doc);
            w.title("O little town of Bethlehem");
            w.gap();
            w.pair(new int[]{3}, new String[]{"G"}, "O little town of Bethlehem,");
            w.pair(new int[]{6, 13, 23}, new String[]{"C", "D", "G"}, "how still we see thee lie");
            w.gap();
            w.gap();
            w.pair(new int[]{2}, new String[]{"G"}, "O morning stars, together");
            w.pair(new int[]{3, 13, 18}, new String[]{"C", "D", "G"}, "proclaim the holy birth,");
            w.gap();
            w.title("Amazing Grace");
            w.gap();
            w.pair(new int[]{1, 7, 17, 25}, new String[]{"G", "G7", "C", "G"}, "Amazing grace how sweet the sound");
            w.pair(new int[]{0}, new String[]{"G"}, "That saved a wretch like me");
            w.newPage();
            w.pair(new int[]{4}, new String[]{"D"}, "Was blind but now I see");
            w.close();
            doc.save(out);
            return out.toByteArray();
        }
    }

    /** Minimal top-down text layout helper for the fixture. */
    private static final class Writer {
        private final PDDocument doc;
        private final PDType1Font courier = new PDType1Font(FontName.COURIER);
        private final PDType1Font courierBold = new PDType1Font(FontName.COURIER_BOLD);
        private final PDType1Font helveticaBold = new PDType1Font(FontName.HELVETICA_BOLD);
        private final PDType1Font helvetica = new PDType1Font(FontName.HELVETICA);
        private PDPageContentStream cs;
        private float y;
        private int page;

        Writer(PDDocument doc) throws IOException {
            this.doc = doc;
            newPage();
        }

        void newPage() throws IOException {
            close();
            PDPage p = new PDPage(PDRectangle.A4);
            doc.addPage(p);
            cs = new PDPageContentStream(doc, p);
            page++;
            text(helvetica, 9, 290, 30, String.valueOf(page)); // page number footer
            y = PDRectangle.A4.getHeight() - 60;
        }

        void title(String t) throws IOException {
            text(courierBold, 16, MARGIN, y, t);
            y -= 22;
        }

        void gap() {
            y -= 15;
        }

        void pair(int[] cols, String[] chords, String lyric) throws IOException {
            for (int i = 0; i < cols.length; i++) {
                text(helveticaBold, 11, MARGIN + cols[i] * COL, y, chords[i]);
            }
            y -= 14;
            text(courier, LYRIC_SIZE, MARGIN, y, lyric);
            y -= 15;
        }

        void text(PDType1Font font, float size, float x, float yy, String s) throws IOException {
            cs.beginText();
            cs.setFont(font, size);
            cs.newLineAtOffset(x, yy);
            cs.showText(s);
            cs.endText();
        }

        void close() throws IOException {
            if (cs != null) cs.close();
            cs = null;
        }
    }
}
