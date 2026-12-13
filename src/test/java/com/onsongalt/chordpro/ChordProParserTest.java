package com.onsongalt.chordpro;

import com.onsongalt.chordpro.Line.Segment;
import org.junit.jupiter.api.Nested;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class ChordProParserTest {

    private final ChordProParser parser = new ChordProParser();

    @Nested
    class SongSelectChordPro {

        private final ChordSheet sheet = parser.parse(resource("amazing-grace.chordpro"));

        @Test
        void readsMetadataFromDirectivesAndFooter() {
            assertThat(sheet.metadata()).isEqualTo(new SongMetadata(
                    "Amazing Grace", "John Newton", "G", 72, "3/4", null, "1234567", "© Words: Public Domain"));
        }

        @Test
        void commentDirectivesStartLabelledSections() {
            assertThat(sheet.sections()).extracting(Section::type, Section::label)
                    .containsExactly(
                            org.assertj.core.groups.Tuple.tuple(SectionType.VERSE, "Verse 1"),
                            org.assertj.core.groups.Tuple.tuple(SectionType.VERSE, "Verse 2"));
        }

        @Test
        void splitsInlineChordsIntoSegments() {
            Line first = sheet.sections().getFirst().lines().getFirst();
            assertThat(first.segments()).containsExactly(
                    new Segment(null, "A"),
                    new Segment("G", "mazing "),
                    new Segment("G7", "grace how "),
                    new Segment("C", "sweet the "),
                    new Segment("G", "sound"));
            assertThat(first.text()).isEqualTo("Amazing grace how sweet the sound");
        }

        @Test
        void footerLinesAreNotPartOfTheBody() {
            assertThat(sheet.sections().getLast().lines())
                    .noneMatch(l -> l.text().contains("CCLI") || l.text().contains("Newton"));
        }
    }

    @Test
    void parsesSongSelectLyricsTextWithPlainHeaders() {
        ChordSheet sheet = parser.parse(resource("amazing-grace-lyrics.txt"));

        assertThat(sheet.metadata().title()).isEqualTo("Amazing Grace");
        assertThat(sheet.metadata().ccliNumber()).isEqualTo("1234567");
        assertThat(sheet.metadata().artist()).isEqualTo("John Newton");
        assertThat(sheet.sections()).extracting(Section::type)
                .containsExactly(SectionType.VERSE, SectionType.CHORUS);
        assertThat(sheet.hasChords()).isFalse();
    }

    @Test
    void importsPlainChordsOverLyricsHymn() {
        ChordSheet sheet = parser.parse(resource("o-little-town.txt"));

        assertThat(sheet.metadata().title()).isEqualTo("O little town of Bethlehem");
        assertThat(sheet.metadata().key()).isEqualTo("G");
        assertThat(sheet.sections()).extracting(Section::label).containsExactly("Verse 1", "Verse 2");
        List<Line> verse1 = sheet.sections().getFirst().lines();
        assertThat(verse1).hasSize(8).allMatch(Line::hasChords);
        assertThat(verse1.get(1).segments()).containsExactly(
                new Segment(null, "how st"),
                new Segment("C", "ill we "),
                new Segment("D", "see thee l"),
                new Segment("G", "ie"));
        assertThat(verse1.get(5).text()).isEqualTo("the everlasting light;");
        assertThat(sheet.sections().get(1).lines().getLast().segments().getLast())
                .isEqualTo(new Segment("D", "bove"));
    }

    @Test
    void sheetsWithHeadingsAreNotRelabelled() {
        ChordSheet sheet = parser.parse("Song\n\nChorus\nG\nLa la\n\nC\nLa");

        assertThat(sheet.sections()).extracting(Section::label).containsExactly("Chorus");
    }

    @Test
    void environmentDirectivesCreateSections() {
        ChordSheet sheet = parser.parse("""
                {t: Song}
                {soc}
                [D]Sing
                {eoc}
                {start_of_bridge: Bridge 2}
                [A]Hey
                {end_of_bridge}
                """);

        assertThat(sheet.sections()).extracting(Section::type, Section::label).containsExactly(
                org.assertj.core.groups.Tuple.tuple(SectionType.CHORUS, "Chorus"),
                org.assertj.core.groups.Tuple.tuple(SectionType.BRIDGE, "Bridge 2"));
    }

    @Test
    void tabBlocksAreKeptVerbatim() {
        ChordSheet sheet = parser.parse("""
                {title: Riff}
                {start_of_tab}
                e|--[0]--3--|
                {end_of_tab}
                """);

        Line line = sheet.sections().getFirst().lines().getFirst();
        assertThat(line.kind()).isEqualTo(Line.Kind.TAB);
        assertThat(line.text()).isEqualTo("e|--[0]--3--|");
    }

    @Test
    void nonSectionCommentsBecomeCommentLines() {
        ChordSheet sheet = parser.parse("{title: X}\n{c: Slowly}\n[C]La");

        assertThat(sheet.sections().getFirst().lines().getFirst())
                .isEqualTo(Line.comment("Slowly"));
    }

    @Test
    void convertsChordsOverLyrics() {
        ChordSheet sheet = parser.parse("""
                Plain Song
                G       C     D
                Here we go again
                """);

        assertThat(sheet.metadata().title()).isEqualTo("Plain Song");
        assertThat(sheet.sections().getFirst().lines().getFirst().segments()).containsExactly(
                new Segment("G", "Here we "),
                new Segment("C", "go aga"),
                new Segment("D", "in"));
    }

    @Test
    void chordOnlyLineWithoutLyricsIsKept() {
        ChordSheet sheet = parser.parse("{title: Intro}\nG  C  D\n\n[G]Words");

        Line intro = sheet.sections().getFirst().lines().getFirst();
        assertThat(intro.segments()).extracting(Segment::chord).containsExactly("G", "C", "D");
    }

    @Test
    void chordLineIsNotMergedIntoFollowingInlineChordLine() {
        ChordSheet sheet = parser.parse("{title: X}\nG  A  Bm\n[G]Hold [A]on");

        assertThat(sheet.sections().getFirst().lines()).hasSize(2);
        assertThat(sheet.sections().getFirst().lines().get(1).text()).isEqualTo("Hold on");
    }

    @Test
    void stripsByteOrderMarkAndWindowsLineEndings() {
        ChordSheet sheet = parser.parse("﻿{title: BOM}\r\n[C]Hi\r\n");

        assertThat(sheet.metadata().title()).isEqualTo("BOM");
        assertThat(sheet.sections().getFirst().lines()).hasSize(1);
    }

    @Test
    void metaDirectiveAndCcliDirective() {
        ChordSheet sheet = parser.parse("{title: M}\n{meta: artist Someone}\n{ccli: 98765}\n{capo: 2}\nla");

        assertThat(sheet.metadata().artist()).isEqualTo("Someone");
        assertThat(sheet.metadata().ccliNumber()).isEqualTo("98765");
        assertThat(sheet.metadata().capo()).isEqualTo(2);
    }

    @Test
    void collapsesRepeatedBlankLinesAndTrimsSectionEdges() {
        ChordSheet sheet = parser.parse("{title: B}\n{c: Verse}\n\n\nOne\n\n\n\nTwo\n\n");

        assertThat(sheet.sections().getFirst().lines()).extracting(Line::text)
                .containsExactly("One", "", "Two");
    }

    @Test
    void rejectsEmptyInput() {
        assertThatThrownBy(() -> parser.parse("  \n ")).isInstanceOf(ChordProParseException.class);
    }

    @ParameterizedTest
    @ValueSource(strings = {"G C D", "Am7  F/C  Gsus4", "Bbmaj7 | N.C.", "C#m7b5 (E)"})
    void recognisesChordLines(String line) {
        assertThat(ChordProParser.isChordLine(line)).isTrue();
    }

    @ParameterizedTest
    @ValueSource(strings = {"A new day", "Go tell it", "[G]Amazing", "{title: x}", "|"})
    void rejectsLyricLines(String line) {
        assertThat(ChordProParser.isChordLine(line)).isFalse();
    }

    private static String resource(String name) {
        try (InputStream in = ChordProParserTest.class.getResourceAsStream("/songselect/" + name)) {
            return new String(in.readAllBytes(), StandardCharsets.UTF_8);
        } catch (IOException e) {
            throw new IllegalStateException(e);
        }
    }
}
