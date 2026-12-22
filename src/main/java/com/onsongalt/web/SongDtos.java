package com.onsongalt.web;

import com.onsongalt.chordpro.ChordSheet;
import com.onsongalt.score.ScoreSummary;
import com.onsongalt.song.Song;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import org.springframework.data.domain.Page;

import java.time.Instant;
import java.util.List;
import java.util.function.Function;

/** Request and response bodies for the song API. */
public final class SongDtos {

    private SongDtos() {
    }

    public record SongRequest(@NotBlank @Size(max = 200_000) String source) {
    }

    public record SongSummary(long id, String title, String artist, String key, String ccliNumber) {
        public static SongSummary of(Song s) {
            return new SongSummary(s.getId(), s.getTitle(), s.getArtist(), s.getKey(), s.getCcliNumber());
        }
    }

    public record SongDetail(long id, String title, String artist, String key, Integer tempo, String time,
                             Integer capo, String ccliNumber, String copyright, String source,
                             ChordSheet sheet, List<ScoreSummary> scores, long version, Instant updatedAt) {
        public static SongDetail of(Song s, ChordSheet sheet, List<ScoreSummary> scores) {
            return new SongDetail(s.getId(), s.getTitle(), s.getArtist(), s.getKey(), s.getTempo(),
                    s.getTimeSignature(), s.getCapo(), s.getCcliNumber(), s.getCopyright(), s.getSource(),
                    sheet, scores, s.getVersion(), s.getUpdatedAt());
        }
    }

    public record PageResponse<T>(List<T> items, int page, int size, long totalItems, int totalPages) {
        static <E, T> PageResponse<T> of(Page<E> page, Function<E, T> mapper) {
            return new PageResponse<>(page.map(mapper).getContent(), page.getNumber(), page.getSize(),
                    page.getTotalElements(), page.getTotalPages());
        }
    }
}
