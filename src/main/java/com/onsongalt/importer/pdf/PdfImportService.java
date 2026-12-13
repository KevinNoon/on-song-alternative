package com.onsongalt.importer.pdf;

import com.onsongalt.chordpro.ChordProParseException;
import com.onsongalt.chordpro.ChordProParser;
import com.onsongalt.chordpro.ChordProWriter;
import com.onsongalt.song.Song;
import com.onsongalt.song.SongService;
import org.springframework.stereotype.Service;

import java.io.IOException;
import java.util.ArrayList;
import java.util.List;

/**
 * Converts a multi-song PDF into ChordPro previews. Nothing is saved here: the leader checks the split and
 * titles, then sends the chosen songs to the batch import.
 */
@Service
public class PdfImportService {

    private final PdfSongExtractor extractor = new PdfSongExtractor();
    private final ChordProParser parser;
    private final ChordProWriter writer = new ChordProWriter();
    private final SongService songService;

    public PdfImportService(ChordProParser parser, SongService songService) {
        this.parser = parser;
        this.songService = songService;
    }

    /**
     * @param existingSongId set when the library already has this song (same CCLI number or title and artist)
     */
    public record Preview(String title, int page, String source, Long existingSongId, int chordLines) {
    }

    public List<Preview> preview(byte[] pdf) throws IOException {
        List<Preview> previews = new ArrayList<>();
        for (PdfSongExtractor.ExtractedSong song : extractor.extract(pdf)) {
            try {
                var sheet = parser.parse(song.text());
                String source = writer.write(sheet);
                int chordLines = (int) sheet.sections().stream().flatMap(s -> s.lines().stream())
                        .filter(com.onsongalt.chordpro.Line::hasChords).count();
                Long existing = songService.findExisting(source).map(Song::getId).orElse(null);
                previews.add(new Preview(sheet.metadata().title(), song.page(), source, existing, chordLines));
            } catch (ChordProParseException e) {
                // an empty fragment: skip it
            }
        }
        return previews;
    }
}
