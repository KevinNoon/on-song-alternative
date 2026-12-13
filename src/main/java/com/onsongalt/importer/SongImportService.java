package com.onsongalt.importer;

import com.onsongalt.song.DuplicateSongException;
import com.onsongalt.song.InvalidSongException;
import com.onsongalt.song.Song;
import com.onsongalt.song.SongService;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import org.springframework.web.multipart.MultipartFile;

import java.io.IOException;
import java.nio.ByteBuffer;
import java.nio.charset.CharacterCodingException;
import java.nio.charset.Charset;
import java.nio.charset.CodingErrorAction;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Locale;
import java.util.Set;

/**
 * Imports songs from files downloaded from CCLI SongSelect (ChordPro or lyrics .txt) or any other
 * ChordPro source. Each file is imported independently: one bad file never aborts the batch.
 */
@Service
public class SongImportService {

    private static final Logger log = LoggerFactory.getLogger(SongImportService.class);
    static final Set<String> ACCEPTED_EXTENSIONS = Set.of("chordpro", "cho", "crd", "chopro", "pro", "txt", "onsong");
    private static final Charset WINDOWS_1252 = Charset.forName("windows-1252");

    private final SongService songService;

    public SongImportService(SongService songService) {
        this.songService = songService;
    }

    public List<ImportResult> importFiles(List<MultipartFile> files, String username) {
        return files.stream().map(file -> importOne(file, username)).toList();
    }

    /** Imports already-converted sources (e.g. the songs a leader confirmed from a PDF preview). */
    public List<ImportResult> importSources(List<String> sources, String username) {
        return sources.stream().map(source -> {
            String label = source.lines().filter(l -> l.startsWith("{title:")).findFirst()
                    .map(l -> l.substring(7, l.length() - 1).strip()).orElse("Song");
            try {
                Song song = songService.create(source, null, username);
                return ImportResult.created(label, song.getId(), song.getTitle());
            } catch (DuplicateSongException e) {
                return ImportResult.duplicate(label, e.existingId(), e.getMessage());
            } catch (InvalidSongException e) {
                return ImportResult.failed(label, e.getMessage());
            }
        }).toList();
    }

    private ImportResult importOne(MultipartFile file, String username) {
        String name = file.getOriginalFilename() == null ? "unnamed" : file.getOriginalFilename();
        String extension = extension(name);
        if (!ACCEPTED_EXTENSIONS.contains(extension)) {
            return ImportResult.failed(name, "Unsupported file type '." + extension + "'. Use ChordPro or .txt files.");
        }
        if (file.isEmpty()) {
            return ImportResult.failed(name, "File is empty");
        }
        try {
            String source = decode(file.getBytes());
            Song song = songService.create(source, baseName(name), username);
            return ImportResult.created(name, song.getId(), song.getTitle());
        } catch (DuplicateSongException e) {
            return ImportResult.duplicate(name, e.existingId(), e.getMessage());
        } catch (InvalidSongException e) {
            return ImportResult.failed(name, e.getMessage());
        } catch (IOException e) {
            log.warn("Could not read uploaded file {}", name, e);
            return ImportResult.failed(name, "Could not read file");
        }
    }

    /** SongSelect files are UTF-8; older tools emit Windows-1252, so fall back when UTF-8 is invalid. */
    static String decode(byte[] bytes) {
        try {
            return StandardCharsets.UTF_8.newDecoder()
                    .onMalformedInput(CodingErrorAction.REPORT)
                    .onUnmappableCharacter(CodingErrorAction.REPORT)
                    .decode(ByteBuffer.wrap(bytes))
                    .toString();
        } catch (CharacterCodingException e) {
            return new String(bytes, WINDOWS_1252);
        }
    }

    private static String extension(String name) {
        int dot = name.lastIndexOf('.');
        return dot < 0 ? "" : name.substring(dot + 1).toLowerCase(Locale.ROOT);
    }

    private static String baseName(String name) {
        String base = name.replaceAll(".*[/\\\\]", "");
        int dot = base.lastIndexOf('.');
        return (dot > 0 ? base.substring(0, dot) : base).replace('_', ' ').strip();
    }
}
