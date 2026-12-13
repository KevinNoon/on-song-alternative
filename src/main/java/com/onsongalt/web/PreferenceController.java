package com.onsongalt.web;

import com.onsongalt.preference.Preferences;
import com.onsongalt.preference.SongPreferenceService;
import jakarta.validation.Valid;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.security.Principal;

/** Every signed-in user, member or leader, owns their own per-song settings. */
@RestController
@RequestMapping("/api/songs/{songId}/preferences")
class PreferenceController {

    private final SongPreferenceService service;

    PreferenceController(SongPreferenceService service) {
        this.service = service;
    }

    @GetMapping
    Preferences get(@PathVariable long songId, Principal principal) {
        return service.get(principal.getName(), songId);
    }

    @PutMapping
    Preferences save(@PathVariable long songId, @Valid @RequestBody Preferences preferences, Principal principal) {
        return service.save(principal.getName(), songId, preferences);
    }
}
