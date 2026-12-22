package com.onsongalt.score;

import com.onsongalt.song.SongService;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.nio.charset.StandardCharsets;
import java.time.Clock;
import java.util.Arrays;
import java.util.Collection;
import java.util.List;
import java.util.Map;
import java.util.function.Predicate;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.stream.Collectors;

/** Sheet music kept with a song: one MusicXML score that suits every key, or one PDF per key. */
@Service
@Transactional(readOnly = true)
public class ScoreService {

    static final int MAX_BYTES = 15 * 1024 * 1024;
    private static final int MAX_NAME = 255;
    private static final Pattern KEY = Pattern.compile("([A-G])([#b]?)(m?)");
    private static final byte[] PDF_MAGIC = "%PDF-".getBytes(StandardCharsets.US_ASCII);

    private final SongScoreRepository repository;
    private final SongService songService;
    private final MusicXmlReader musicXmlReader;
    private final Clock clock;

    public ScoreService(SongScoreRepository repository, SongService songService, MusicXmlReader musicXmlReader, Clock clock) {
        this.repository = repository;
        this.songService = songService;
        this.musicXmlReader = musicXmlReader;
        this.clock = clock;
    }

    public List<ScoreSummary> list(long songId) {
        return list(List.of(songId)).getOrDefault(songId, List.of());
    }

    /** Scores by song id; songs without any are absent. */
    public Map<Long, List<ScoreSummary>> list(Collection<Long> songIds) {
        if (songIds.isEmpty()) {
            return Map.of();
        }
        return repository.findSummaries(songIds).stream().collect(Collectors.groupingBy(
                SongScoreRepository.SongSummary::songId,
                Collectors.mapping(SongScoreRepository.SongSummary::summary, Collectors.toList())));
    }

    public SongScore get(long songId, long scoreId) {
        return repository.findByIdAndSongId(scoreId, songId).orElseThrow(() -> new ScoreNotFoundException(scoreId));
    }

    /**
     * Adds a score, replacing the one it supersedes: the song's MusicXML, or its PDF in the same key.
     *
     * @param pdfKey the key a PDF is printed in; ignored for MusicXML, which says so itself
     */
    @Transactional
    public ScoreSummary add(long songId, String fileName, byte[] file, String pdfKey, String username) {
        songService.get(songId); // 404 for unknown songs
        if (file.length == 0) {
            throw new InvalidScoreException("That file is empty.");
        }
        if (file.length > MAX_BYTES) {
            throw new InvalidScoreException("That file is too large. The limit is 15 MB.");
        }
        SongScore score;
        Predicate<ScoreSummary> superseded;
        if (isPdf(file)) {
            int pitch = pitch(pdfKey);
            boolean minor = pdfKey.endsWith("m");
            score = SongScore.pdf(songId, pdfKey, name(fileName), file, username, clock.instant());
            superseded = s -> s.kind() == ScoreKind.PDF && pitch(s.key()) == pitch && s.key().endsWith("m") == minor;
        } else {
            MusicXmlReader.MusicXml music = musicXmlReader.read(file);
            score = SongScore.musicXml(songId, music.fifths(), name(fileName), music.xml(), username, clock.instant());
            superseded = s -> s.kind() == ScoreKind.MUSICXML;
        }
        List<Long> old = list(songId).stream().filter(superseded).map(ScoreSummary::id).toList();
        repository.deleteAllByIdInBatch(old);
        return repository.save(score).summary();
    }

    @Transactional
    public void delete(long songId, long scoreId) {
        repository.deleteByIdAndSongId(scoreId, songId);
    }

    private static boolean isPdf(byte[] file) {
        return file.length > PDF_MAGIC.length
                && Arrays.equals(file, 0, PDF_MAGIC.length, PDF_MAGIC, 0, PDF_MAGIC.length);
    }

    /** Semitones above C, so C# and Db count as the same key. */
    private static int pitch(String key) {
        Matcher m = KEY.matcher(key == null ? "" : key);
        if (!m.matches()) {
            throw new InvalidScoreException("Choose the key this PDF is printed in.");
        }
        int natural = switch (m.group(1)) {
            case "C" -> 0;
            case "D" -> 2;
            case "E" -> 4;
            case "F" -> 5;
            case "G" -> 7;
            case "A" -> 9;
            default -> 11;
        };
        int accidental = switch (m.group(2)) {
            case "#" -> 1;
            case "b" -> -1;
            default -> 0;
        };
        return Math.floorMod(natural + accidental, 12);
    }

    private static String name(String fileName) {
        String name = fileName == null || fileName.isBlank() ? "score" : fileName.strip();
        return name.length() > MAX_NAME ? name.substring(name.length() - MAX_NAME) : name;
    }
}
