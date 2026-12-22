package com.onsongalt.web;

import com.onsongalt.preference.Preferences;
import com.onsongalt.preference.SongPreferenceService;
import com.onsongalt.score.ScoreService;
import com.onsongalt.score.ScoreSummary;
import com.onsongalt.setlist.Setlist;
import com.onsongalt.setlist.Setlist.ItemSpec;
import com.onsongalt.setlist.SetlistItem;
import com.onsongalt.setlist.SetlistService;
import com.onsongalt.song.Song;
import com.onsongalt.song.SongRepository;
import com.onsongalt.song.SongService;
import com.onsongalt.web.SongDtos.SongDetail;
import com.onsongalt.web.SongDtos.SongSummary;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import java.net.URI;
import java.security.Principal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import java.util.function.Function;
import java.util.stream.Collectors;

@RestController
@RequestMapping("/api/setlists")
class SetlistController {

    private final SetlistService setlistService;
    private final SongService songService;
    private final SongRepository songRepository;
    private final SongPreferenceService preferenceService;
    private final ScoreService scoreService;

    SetlistController(SetlistService setlistService, SongService songService, SongRepository songRepository,
                      SongPreferenceService preferenceService, ScoreService scoreService) {
        this.setlistService = setlistService;
        this.songService = songService;
        this.songRepository = songRepository;
        this.preferenceService = preferenceService;
        this.scoreService = scoreService;
    }

    record ItemRequest(@NotNull Long songId, @Min(-11) @Max(11) int transpose, @Size(max = 1000) String notes) {
    }

    record SetlistRequest(@NotBlank @Size(max = 200) String name, LocalDate eventDate, @Size(max = 4000) String notes,
                          @NotNull @Size(max = 100) List<@Valid @NotNull ItemRequest> items) {
        List<ItemSpec> specs() {
            return items.stream().map(i -> new ItemSpec(i.songId(), i.transpose(), i.notes())).toList();
        }
    }

    record SetlistSummary(long id, String name, LocalDate eventDate, int songCount, Instant updatedAt) {
        static SetlistSummary of(Setlist s) {
            return new SetlistSummary(s.getId(), s.getName(), s.getEventDate(), s.getItems().size(), s.getUpdatedAt());
        }
    }

    record ItemResponse(SongSummary song, int transpose, String notes) {
    }

    record SetlistDetail(long id, String name, LocalDate eventDate, String notes, List<ItemResponse> items,
                         long version, Instant updatedAt) {
    }

    /** Everything needed to perform the set with no network: songs, parsed charts and the caller's settings. */
    record OfflineItem(SongDetail song, int transpose, String notes, Preferences preferences) {
    }

    record OfflineBundle(long id, String name, LocalDate eventDate, String notes, List<OfflineItem> items,
                         long version, Instant updatedAt) {
    }

    @GetMapping
    @Transactional(readOnly = true)
    List<SetlistSummary> list() {
        return setlistService.list().stream().map(SetlistSummary::of).toList();
    }

    @GetMapping("/{id}")
    @Transactional(readOnly = true)
    SetlistDetail get(@PathVariable long id) {
        return detail(setlistService.get(id));
    }

    @GetMapping("/{id}/offline")
    @Transactional(readOnly = true)
    OfflineBundle offline(@PathVariable long id, Principal principal) {
        Setlist setlist = setlistService.get(id);
        Map<Long, Song> songs = songsFor(setlist);
        Map<Long, Preferences> prefs = preferenceService.getAll(principal.getName(), songs.keySet());
        Map<Long, List<ScoreSummary>> scores = scoreService.list(songs.keySet());
        List<OfflineItem> items = setlist.getItems().stream()
                .filter(i -> songs.containsKey(i.getSongId()))
                .map(i -> {
                    Song song = songs.get(i.getSongId());
                    return new OfflineItem(SongDetail.of(song, songService.parse(song), scores.getOrDefault(song.getId(), List.of())), i.getTranspose(), i.getNotes(),
                            prefs.getOrDefault(song.getId(), Preferences.defaultsFor(song)));
                })
                .toList();
        return new OfflineBundle(setlist.getId(), setlist.getName(), setlist.getEventDate(), setlist.getNotes(),
                items, setlist.getVersion(), setlist.getUpdatedAt());
    }

    @PostMapping
    ResponseEntity<SetlistDetail> create(@Valid @RequestBody SetlistRequest request, Principal principal) {
        Setlist created = setlistService.create(request.name(), request.eventDate(), request.notes(), request.specs(),
                principal.getName());
        return ResponseEntity.created(URI.create("/api/setlists/" + created.getId())).body(detail(created));
    }

    @PutMapping("/{id}")
    SetlistDetail update(@PathVariable long id, @Valid @RequestBody SetlistRequest request) {
        return detail(setlistService.update(id, request.name(), request.eventDate(), request.notes(), request.specs()));
    }

    @DeleteMapping("/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void delete(@PathVariable long id) {
        setlistService.delete(id);
    }

    private SetlistDetail detail(Setlist setlist) {
        Map<Long, Song> songs = songsFor(setlist);
        List<ItemResponse> items = setlist.getItems().stream()
                .filter(i -> songs.containsKey(i.getSongId()))
                .map(i -> new ItemResponse(SongSummary.of(songs.get(i.getSongId())), i.getTranspose(), i.getNotes()))
                .toList();
        return new SetlistDetail(setlist.getId(), setlist.getName(), setlist.getEventDate(), setlist.getNotes(), items,
                setlist.getVersion(), setlist.getUpdatedAt());
    }

    private Map<Long, Song> songsFor(Setlist setlist) {
        List<Long> ids = setlist.getItems().stream().map(SetlistItem::getSongId).toList();
        return songRepository.findByIdIn(ids).stream().collect(Collectors.toMap(Song::getId, Function.identity()));
    }
}
