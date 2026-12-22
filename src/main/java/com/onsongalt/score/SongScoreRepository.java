package com.onsongalt.score;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;

import java.util.Collection;
import java.util.List;
import java.util.Optional;

public interface SongScoreRepository extends JpaRepository<SongScore, Long> {

    /** A summary together with its song, so many songs can be loaded in one query without the files. */
    record SongSummary(long songId, long id, ScoreKind kind, String key, Integer fifths, String fileName) {
        ScoreSummary summary() {
            return new ScoreSummary(id, kind, key, fifths, fileName);
        }
    }

    @Query("""
            select new com.onsongalt.score.SongScoreRepository$SongSummary(s.songId, s.id, s.kind, s.key, s.fifths, s.fileName)
            from SongScore s where s.songId in :songIds order by s.id""")
    List<SongSummary> findSummaries(Collection<Long> songIds);

    Optional<SongScore> findByIdAndSongId(long id, long songId);

    void deleteByIdAndSongId(long id, long songId);
}
