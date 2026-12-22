package com.onsongalt.score;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.zip.ZipEntry;
import java.util.zip.ZipOutputStream;

import static org.junit.jupiter.api.Assertions.assertArrayEquals;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;

class MusicXmlReaderTest {

    private static final String DOCTYPE = "<!DOCTYPE score-partwise PUBLIC \"-//Recordare//DTD MusicXML 4.0 Partwise//EN\" "
            + "\"http://www.musicxml.org/dtds/partwise.dtd\">";

    private final MusicXmlReader reader = new MusicXmlReader();

    private static String score(String fifths) {
        return "<?xml version=\"1.0\"?>" + DOCTYPE + "<score-partwise><part id=\"P1\"><measure number=\"1\"><attributes>"
                + "<key><fifths>" + fifths + "</fifths></key></attributes></measure></part></score-partwise>";
    }

    private static byte[] zip(String... namesAndContents) throws IOException {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        try (ZipOutputStream zip = new ZipOutputStream(out)) {
            for (int i = 0; i < namesAndContents.length; i += 2) {
                zip.putNextEntry(new ZipEntry(namesAndContents[i]));
                zip.write(namesAndContents[i + 1].getBytes(StandardCharsets.UTF_8));
            }
        }
        return out.toByteArray();
    }

    @Test
    void readsKeySignatureWithoutFetchingTheDtd() {
        assertEquals(-3, reader.read(score("-3").getBytes(StandardCharsets.UTF_8)).fifths());
    }

    @Test
    void convertsUtf16ToUtf8() {
        MusicXmlReader.MusicXml music = reader.read(score("2").getBytes(StandardCharsets.UTF_16));
        assertEquals(2, music.fifths());
        assertArrayEquals(score("2").getBytes(StandardCharsets.UTF_8), music.xml());
    }

    @Test
    void unpacksCompressedScoresUsingTheContainer() throws IOException {
        byte[] mxl = zip("META-INF/container.xml",
                "<container><rootfiles><rootfile full-path=\"music/main.xml\"/></rootfiles></container>",
                "other.xml", score("1"), "music/main.xml", score("4"));
        assertEquals(4, reader.read(mxl).fifths());
    }

    @Test
    void unpacksCompressedScoresWithoutAContainer() throws IOException {
        assertEquals(1, reader.read(zip("readme.txt", "hi", "song.musicxml", score("1"))).fifths());
    }

    @Test
    void refusesZipWithNoScore() throws IOException {
        byte[] file = zip("readme.txt", "hi");
        assertThrows(InvalidScoreException.class, () -> reader.read(file));
    }

    @ParameterizedTest
    @ValueSource(strings = {"not xml", "<html/>", "<score-timewise/>", "<score-partwise><part>", "{title: Song}"})
    void refusesAnythingElse(String text) {
        byte[] file = text.getBytes(StandardCharsets.UTF_8);
        assertThrows(InvalidScoreException.class, () -> reader.read(file));
    }
}
