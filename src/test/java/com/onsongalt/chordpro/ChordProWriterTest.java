package com.onsongalt.chordpro;

import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;

class ChordProWriterTest {

    private final ChordProParser parser = new ChordProParser();
    private final ChordProWriter writer = new ChordProWriter();

    @Test
    void convertsChordsOverLyricsToChordPro() {
        String chordPro = writer.write(parser.parse("""
                My Song

                G       C
                Here we go
                D
                Again

                Em
                Second verse
                """));

        assertThat(chordPro).isEqualTo("""
                {title: My Song}
                {key: G}

                {comment: Verse 1}
                [G]Here we [C]go
                [D]Again

                {comment: Verse 2}
                [Em]Second verse
                """);
    }

    @Test
    void roundTripsEverythingTheParserUnderstands() {
        String source = """
                {title: Round Trip}
                {artist: Someone}
                {key: D}
                {tempo: 90}
                {time: 6/8}
                {capo: 2}
                {ccli: 12345}
                {copyright: Public Domain}

                {comment: Chorus}
                [D]Sing [A/C#]it
                {comment: softly}
                {start_of_tab}
                e|--0--|
                {end_of_tab}
                """;
        ChordSheet once = parser.parse(source);
        ChordSheet twice = parser.parse(writer.write(once));

        assertThat(twice).isEqualTo(once);
    }
}
