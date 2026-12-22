package com.onsongalt.web;

import com.onsongalt.score.InvalidScoreException;
import com.onsongalt.score.ScoreKind;
import com.onsongalt.score.ScoreService;
import com.onsongalt.score.ScoreSummary;
import com.onsongalt.score.SongScore;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RequestPart;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

import java.io.IOException;
import java.security.Principal;
import java.util.List;

/** Piano scores kept beside a song's chord chart. Everyone reads them; leaders add and remove them. */
@RestController
@RequestMapping("/api/songs/{songId}/scores")
class ScoreController {

    private static final MediaType MUSICXML = MediaType.parseMediaType("application/vnd.recordare.musicxml+xml;charset=UTF-8");

    private final ScoreService service;

    ScoreController(ScoreService service) {
        this.service = service;
    }

    @GetMapping
    List<ScoreSummary> list(@PathVariable long songId) {
        return service.list(songId);
    }

    @GetMapping("/{scoreId}")
    ResponseEntity<byte[]> content(@PathVariable long songId, @PathVariable long scoreId) {
        SongScore score = service.get(songId, scoreId);
        return ResponseEntity.ok()
                .contentType(score.getKind() == ScoreKind.PDF ? MediaType.APPLICATION_PDF : MUSICXML)
                .body(score.getContent());
    }

    @PostMapping(consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    @ResponseStatus(HttpStatus.CREATED)
    ScoreSummary add(@PathVariable long songId, @RequestPart("file") MultipartFile file,
                     @RequestParam(required = false) String key, Principal principal) {
        try {
            return service.add(songId, file.getOriginalFilename(), file.getBytes(), key, principal.getName());
        } catch (IOException e) {
            throw new InvalidScoreException("Could not read that file. Try uploading it again.");
        }
    }

    @DeleteMapping("/{scoreId}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void delete(@PathVariable long songId, @PathVariable long scoreId) {
        service.delete(songId, scoreId);
    }
}
