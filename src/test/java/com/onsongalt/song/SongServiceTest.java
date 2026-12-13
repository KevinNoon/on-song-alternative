package com.onsongalt.song;

import com.onsongalt.chordpro.ChordProParser;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.test.util.ReflectionTestUtils;

import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class SongServiceTest {

    @Mock
    private SongRepository repository;

    private SongService service;

    @BeforeEach
    void setUp() {
        service = new SongService(repository, new ChordProParser());
    }

    @Test
    void createsSongWithMetadataFromSource() {
        when(repository.findByCcliNumber("111")).thenReturn(Optional.empty());
        when(repository.findFirstBySearchTitle("hello world")).thenReturn(Optional.empty());
        when(repository.save(any(Song.class))).thenAnswer(inv -> inv.getArgument(0));

        Song song = service.create("{title: Hello, World!}\n{key: D}\n{ccli: 111}\n[D]Hi", null, "kevin");

        assertThat(song.getTitle()).isEqualTo("Hello, World!");
        assertThat(song.getSearchTitle()).isEqualTo("hello world");
        assertThat(song.getKey()).isEqualTo("D");
        assertThat(song.getCcliNumber()).isEqualTo("111");
        assertThat(song.getCreatedBy()).isEqualTo("kevin");
    }

    @Test
    void usesFallbackTitleWhenSourceHasNone() {
        when(repository.save(any(Song.class))).thenAnswer(inv -> inv.getArgument(0));
        when(repository.findFirstBySearchTitle(any())).thenReturn(Optional.empty());

        Song song = service.create("{key: C}\n[C]La", "From File", "kevin");

        assertThat(song.getTitle()).isEqualTo("From File");
    }

    @Test
    void rejectsSongWithoutTitle() {
        assertThatThrownBy(() -> service.create("{key: C}\n[C]La", null, "kevin"))
                .isInstanceOf(InvalidSongException.class)
                .hasMessageContaining("title");
        verify(repository, never()).save(any());
    }

    @Test
    void rejectsDuplicateCcliNumber() {
        Song existing = songWithId(7L, "{title: Old}\n{ccli: 222}");
        when(repository.findByCcliNumber("222")).thenReturn(Optional.of(existing));

        assertThatThrownBy(() -> service.create("{title: New}\n{ccli: 222}", null, "kevin"))
                .isInstanceOfSatisfying(DuplicateSongException.class,
                        e -> assertThat(e.existingId()).isEqualTo(7L));
    }

    @Test
    void sameTitleByDifferentArtistIsNotADuplicate() {
        Song existing = songWithId(3L, "{title: Holy}\n{artist: Someone Else}");
        when(repository.findFirstBySearchTitle("holy")).thenReturn(Optional.of(existing));
        when(repository.save(any(Song.class))).thenAnswer(inv -> inv.getArgument(0));

        Song song = service.create("{title: Holy}\n{artist: Me}", null, "kevin");

        assertThat(song.getArtist()).isEqualTo("Me");
    }

    @Test
    void updateAllowsKeepingItsOwnCcliNumber() {
        Song existing = songWithId(5L, "{title: Old}\n{ccli: 333}");
        when(repository.findById(5L)).thenReturn(Optional.of(existing));
        when(repository.findByCcliNumber("333")).thenReturn(Optional.of(existing));

        Song updated = service.update(5L, "{title: Renamed}\n{ccli: 333}");

        assertThat(updated.getTitle()).isEqualTo("Renamed");
    }

    @Test
    void updateOfMissingSongThrowsNotFound() {
        when(repository.findById(9L)).thenReturn(Optional.empty());

        assertThatThrownBy(() -> service.update(9L, "{title: X}"))
                .isInstanceOf(SongNotFoundException.class);
    }

    private static Song songWithId(long id, String source) {
        Song song = new Song(source, new ChordProParser().parse(source).metadata(), "kevin");
        ReflectionTestUtils.setField(song, "id", id);
        return song;
    }

}
