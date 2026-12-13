package com.onsongalt.importer;

import com.onsongalt.importer.ImportResult.Status;
import com.onsongalt.song.DuplicateSongException;
import com.onsongalt.song.InvalidSongException;
import com.onsongalt.song.Song;
import com.onsongalt.song.SongService;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.mock.web.MockMultipartFile;

import java.nio.charset.Charset;
import java.nio.charset.StandardCharsets;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class SongImportServiceTest {

    @Mock
    private SongService songService;

    @InjectMocks
    private SongImportService importService;

    @Test
    void importsEachFileIndependently() {
        Song created = mock(Song.class);
        when(created.getId()).thenReturn(1L);
        when(created.getTitle()).thenReturn("Good");
        when(songService.create(eq("{title: Good}"), eq("good"), eq("kevin"))).thenReturn(created);
        when(songService.create(eq("{title: Dup}"), anyString(), eq("kevin")))
                .thenThrow(new DuplicateSongException("Dup", 9L));
        when(songService.create(eq("{key: C}"), anyString(), eq("kevin")))
                .thenThrow(new InvalidSongException("no title"));

        List<ImportResult> results = importService.importFiles(List.of(
                file("good.chordpro", "{title: Good}"),
                file("dup.cho", "{title: Dup}"),
                file("bad.txt", "{key: C}")), "kevin");

        assertThat(results).extracting(ImportResult::fileName, ImportResult::status, ImportResult::songId)
                .containsExactly(
                        org.assertj.core.groups.Tuple.tuple("good.chordpro", Status.CREATED, 1L),
                        org.assertj.core.groups.Tuple.tuple("dup.cho", Status.DUPLICATE, 9L),
                        org.assertj.core.groups.Tuple.tuple("bad.txt", Status.FAILED, null));
    }

    @Test
    void rejectsUnsupportedFileTypesWithoutTouchingTheLibrary() {
        List<ImportResult> results = importService.importFiles(
                List.of(file("chart.pdf", "%PDF"), file("empty.cho", "")), "kevin");

        assertThat(results).extracting(ImportResult::status).containsOnly(Status.FAILED);
        assertThat(results.getFirst().message()).contains(".pdf");
        verifyNoInteractions(songService);
    }

    @Test
    void decodesUtf8AndFallsBackToWindows1252() {
        assertThat(SongImportService.decode("© Café".getBytes(StandardCharsets.UTF_8))).isEqualTo("© Café");
        assertThat(SongImportService.decode("© Café".getBytes(Charset.forName("windows-1252")))).isEqualTo("© Café");
    }

    private static MockMultipartFile file(String name, String content) {
        return new MockMultipartFile("files", name, "text/plain", content.getBytes(StandardCharsets.UTF_8));
    }
}
