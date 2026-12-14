package com.onsongalt.preference;

import com.onsongalt.song.SongService;
import com.onsongalt.user.UserService;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
@Transactional(readOnly = true)
public class SongPreferenceService {

    private final SongPreferenceRepository repository;
    private final UserService userService;
    private final SongService songService;

    public SongPreferenceService(SongPreferenceRepository repository, UserService userService, SongService songService) {
        this.repository = repository;
        this.userService = userService;
        this.songService = songService;
    }

    /** The user's settings, or the song's own defaults (its {capo: n} line) when they have saved none. */
    public Preferences get(String username, long songId) {
        long userId = userService.byUsername(username).getId();
        return repository.findByUserIdAndSongId(userId, songId).map(Preferences::of)
                .orElseGet(() -> Preferences.defaultsFor(songService.get(songId)));
    }

    /** The user's settings for each of the given songs; songs without saved settings are absent. */
    public java.util.Map<Long, Preferences> getAll(String username, java.util.Collection<Long> songIds) {
        long userId = userService.byUsername(username).getId();
        return repository.findByUserIdAndSongIdIn(userId, songIds).stream()
                .collect(java.util.stream.Collectors.toMap(SongPreference::getSongId, Preferences::of));
    }

    @Transactional
    public Preferences save(String username, long songId, Preferences preferences) {
        songService.get(songId); // 404 for unknown songs
        long userId = userService.byUsername(username).getId();
        SongPreference entity = repository.findByUserIdAndSongId(userId, songId)
                .orElseGet(() -> repository.save(new SongPreference(userId, songId)));
        entity.update(preferences.transpose(), preferences.capo(), preferences.notes(), preferences.spelling());
        return Preferences.of(entity);
    }
}
