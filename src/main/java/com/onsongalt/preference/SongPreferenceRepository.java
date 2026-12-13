package com.onsongalt.preference;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.Collection;
import java.util.List;
import java.util.Optional;

public interface SongPreferenceRepository extends JpaRepository<SongPreference, Long> {

    Optional<SongPreference> findByUserIdAndSongId(long userId, long songId);

    List<SongPreference> findByUserIdAndSongIdIn(long userId, Collection<Long> songIds);
}
