package com.onsongalt.song;

import com.onsongalt.chordpro.ChordProParseException;
import com.onsongalt.chordpro.ChordProParser;
import com.onsongalt.chordpro.ChordSheet;
import com.onsongalt.chordpro.SongMetadata;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.Objects;
import java.util.Optional;

@Service
@Transactional(readOnly = true)
public class SongService {

    private final SongRepository repository;
    private final ChordProParser parser;

    public SongService(SongRepository repository, ChordProParser parser) {
        this.repository = repository;
        this.parser = parser;
    }

    public Page<Song> search(String query, Pageable pageable) {
        return repository.search(Song.normalize(query), pageable);
    }

    public Song get(long id) {
        return repository.findById(id).orElseThrow(() -> new SongNotFoundException(id));
    }

    public ChordSheet parse(Song song) {
        return parser.parse(song.getSource());
    }

    /**
     * Creates a song from ChordPro source.
     *
     * @param fallbackTitle used when the source has no title (e.g. the uploaded file name); may be null
     * @throws InvalidSongException   if the source cannot be parsed or has no title
     * @throws DuplicateSongException if the same CCLI number or title/artist already exists
     */
    @Transactional
    public Song create(String source, String fallbackTitle, String username) {
        SongMetadata metadata = parseMetadata(source, fallbackTitle);
        findDuplicate(metadata).ifPresent(existing -> {
            throw new DuplicateSongException(metadata.title(), existing.getId());
        });
        return repository.save(new Song(source, metadata, username));
    }

    @Transactional
    public Song update(long id, String source) {
        Song song = get(id);
        SongMetadata metadata = parseMetadata(source, song.getTitle());
        findDuplicate(metadata)
                .filter(other -> !other.getId().equals(id))
                .ifPresent(other -> {
                    throw new DuplicateSongException(metadata.title(), other.getId());
                });
        song.apply(source, metadata);
        return song;
    }

    @Transactional
    public void delete(long id) {
        repository.delete(get(id));
    }

    /** The library song this source would duplicate, if any. Used to flag duplicates in import previews. */
    public Optional<Song> findExisting(String source) {
        try {
            return findDuplicate(parseMetadata(source, null));
        } catch (InvalidSongException e) {
            return Optional.empty();
        }
    }

    /** Same CCLI number, or (when either has none) the same normalised title and artist. */
    Optional<Song> findDuplicate(SongMetadata metadata) {
        if (metadata.ccliNumber() != null) {
            Optional<Song> byCcli = repository.findByCcliNumber(metadata.ccliNumber());
            if (byCcli.isPresent()) {
                return byCcli;
            }
        }
        return repository.findFirstBySearchTitle(Song.normalize(metadata.title()))
                .filter(s -> s.getCcliNumber() == null || metadata.ccliNumber() == null)
                .filter(s -> Objects.equals(Song.normalize(s.getArtist()), Song.normalize(metadata.artist())));
    }

    private SongMetadata parseMetadata(String source, String fallbackTitle) {
        SongMetadata m;
        try {
            m = parser.parse(source).metadata();
        } catch (ChordProParseException e) {
            throw new InvalidSongException(e.getMessage());
        }
        String title = m.title() != null && !m.title().isBlank() ? m.title().strip() : fallbackTitle;
        if (title == null || title.isBlank()) {
            throw new InvalidSongException("Song has no title. Add a {title: ...} line.");
        }
        return new SongMetadata(title, m.artist(), m.key(), m.tempo(), m.time(), m.capo(), m.ccliNumber(), m.copyright());
    }
}
