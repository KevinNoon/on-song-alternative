package com.onsongalt.annotation;

import com.onsongalt.song.SongService;
import com.onsongalt.user.UserService;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Clock;
import java.util.Optional;

/** Each user's own annotations per song; nobody else sees them. */
@Service
@Transactional(readOnly = true)
public class AnnotationService {

    /** Upper bound for the stored JSON, about 1 MB of text: plenty for handwriting over one chart. */
    public static final int MAX_LENGTH = 1_000_000;

    private final SongAnnotationRepository repository;
    private final UserService userService;
    private final SongService songService;
    private final Clock clock;

    public AnnotationService(SongAnnotationRepository repository, UserService userService, SongService songService, Clock clock) {
        this.repository = repository;
        this.userService = userService;
        this.songService = songService;
        this.clock = clock;
    }

    public Optional<SongAnnotation> get(String username, long songId) {
        return repository.findByUserIdAndSongId(userId(username), songId);
    }

    @Transactional
    public SongAnnotation save(String username, long songId, String data) {
        songService.get(songId); // 404 for unknown songs
        long userId = userId(username);
        SongAnnotation entity = repository.findByUserIdAndSongId(userId, songId)
                .orElseGet(() -> new SongAnnotation(userId, songId));
        entity.update(data, clock.instant());
        return repository.save(entity);
    }

    @Transactional
    public void delete(String username, long songId) {
        repository.deleteByUserIdAndSongId(userId(username), songId);
    }

    private long userId(String username) {
        return userService.byUsername(username).getId();
    }
}
