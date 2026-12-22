package com.onsongalt.web;

import com.onsongalt.importer.ImportResult;
import com.onsongalt.importer.SongImportService;
import com.onsongalt.score.ScoreService;
import com.onsongalt.song.Song;
import com.onsongalt.song.SongService;
import com.onsongalt.web.SongDtos.PageResponse;
import com.onsongalt.web.SongDtos.SongDetail;
import com.onsongalt.web.SongDtos.SongRequest;
import com.onsongalt.web.SongDtos.SongSummary;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Sort;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RequestPart;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

import java.net.URI;
import java.security.Principal;
import java.util.List;

@RestController
@RequestMapping("/api/songs")
class SongController {

    private static final int MAX_PAGE_SIZE = 200;

    private final SongService songService;
    private final SongImportService importService;
    private final com.onsongalt.importer.pdf.PdfImportService pdfImportService;
    private final ScoreService scoreService;

    SongController(SongService songService, SongImportService importService,
                   com.onsongalt.importer.pdf.PdfImportService pdfImportService, ScoreService scoreService) {
        this.songService = songService;
        this.importService = importService;
        this.pdfImportService = pdfImportService;
        this.scoreService = scoreService;
    }

    record BatchImportRequest(@NotNull @Size(min = 1, max = 300) List<@NotBlank @Size(max = 200_000) String> sources) {
    }

    /** Step 1 of PDF import: split and convert, without saving. */
    @PostMapping(path = "/import/pdf", consumes = "multipart/form-data")
    List<com.onsongalt.importer.pdf.PdfImportService.Preview> previewPdf(@RequestPart("file") MultipartFile file) {
        try {
            return pdfImportService.preview(file.getBytes());
        } catch (java.io.IOException e) {
            throw new com.onsongalt.song.InvalidSongException("Could not read that PDF. Is it a text PDF rather than a scan?");
        }
    }

    /** Step 2 of PDF import: save the songs the leader confirmed (possibly edited). */
    @PostMapping("/import/batch")
    List<ImportResult> importBatch(@Valid @RequestBody BatchImportRequest request, Principal principal) {
        return importService.importSources(request.sources(), principal.getName());
    }

    @GetMapping
    PageResponse<SongSummary> search(@RequestParam(defaultValue = "") String q,
                                     @RequestParam(defaultValue = "0") int page,
                                     @RequestParam(defaultValue = "50") int size) {
        var pageable = PageRequest.of(Math.max(page, 0), Math.clamp(size, 1, MAX_PAGE_SIZE),
                Sort.by("searchTitle"));
        return PageResponse.of(songService.search(q, pageable), SongSummary::of);
    }

    @GetMapping("/{id}")
    SongDetail get(@PathVariable long id) {
        Song song = songService.get(id);
        return detail(song);
    }

    @PostMapping
    ResponseEntity<SongDetail> create(@Valid @RequestBody SongRequest request, Principal principal) {
        Song song = songService.create(request.source(), null, principal.getName());
        return ResponseEntity.created(URI.create("/api/songs/" + song.getId()))
                .body(detail(song));
    }

    @PutMapping("/{id}")
    SongDetail update(@PathVariable long id, @Valid @RequestBody SongRequest request) {
        Song song = songService.update(id, request.source());
        return detail(song);
    }

    private SongDetail detail(Song song) {
        return SongDetail.of(song, songService.parse(song), scoreService.list(song.getId()));
    }

    @DeleteMapping("/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void delete(@PathVariable long id) {
        songService.delete(id);
    }

    /** Bulk import of SongSelect / ChordPro downloads. Always 200; check each result's status. */
    @PostMapping(path = "/import", consumes = "multipart/form-data")
    List<ImportResult> importFiles(@RequestPart("files") List<MultipartFile> files, Principal principal) {
        return importService.importFiles(files, principal.getName());
    }
}
