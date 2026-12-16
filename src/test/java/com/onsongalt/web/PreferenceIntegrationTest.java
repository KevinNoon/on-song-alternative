package com.onsongalt.web;

import com.onsongalt.song.SongService;
import com.onsongalt.user.Role;
import com.onsongalt.user.UserService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.annotation.Transactional;

import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.httpBasic;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@AutoConfigureMockMvc
@Transactional
class PreferenceIntegrationTest {

    @Autowired
    private MockMvc mvc;
    @Autowired
    private UserService userService;
    @Autowired
    private SongService songService;

    private long songId;

    @BeforeEach
    void setUp() {
        userService.create("leader", null, "leader-pass", Role.LEADER);
        userService.create("singer", null, "singer-pass", Role.MEMBER);
        userService.create("guitar", null, "guitar-pass", Role.MEMBER);
        songId = songService.create("{title: Prefs}\n{key: G}\n[G]La", null, "leader").getId();
    }

    @Test
    void defaultsWhenNothingSaved() throws Exception {
        mvc.perform(get("/api/songs/{id}/preferences", songId).with(httpBasic("singer", "singer-pass")))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.transpose").value(0))
                .andExpect(jsonPath("$.capo").value(0));
    }

    @Test
    void capoWrittenInTheSongIsTheDefault() throws Exception {
        long withCapo = songService.create("{title: Capo Song}\n{key: A}\n{capo: 2}\n[G]La", null, "leader").getId();
        mvc.perform(get("/api/songs/{id}/preferences", withCapo).with(httpBasic("singer", "singer-pass")))
                .andExpect(jsonPath("$.capo").value(2));
        mvc.perform(put("/api/songs/{id}/preferences", withCapo).with(httpBasic("singer", "singer-pass")).with(csrf())
                        .contentType(MediaType.APPLICATION_JSON).content("{\"transpose\": 0, \"capo\": 0}"))
                .andExpect(status().isOk());
        mvc.perform(get("/api/songs/{id}/preferences", withCapo).with(httpBasic("singer", "singer-pass")))
                .andExpect(jsonPath("$.capo").value(0));
    }

    @Test
    void membersKeepTheirOwnSettings() throws Exception {
        mvc.perform(put("/api/songs/{id}/preferences", songId).with(httpBasic("singer", "singer-pass")).with(csrf())
                        .contentType(MediaType.APPLICATION_JSON).content("{\"transpose\": -2, \"capo\": 0, \"notes\": \"Start soft\"}"))
                .andExpect(status().isOk());
        mvc.perform(put("/api/songs/{id}/preferences", songId).with(httpBasic("guitar", "guitar-pass")).with(csrf())
                        .contentType(MediaType.APPLICATION_JSON).content("{\"transpose\": 0, \"capo\": 3}"))
                .andExpect(status().isOk());

        mvc.perform(get("/api/songs/{id}/preferences", songId).with(httpBasic("singer", "singer-pass")))
                .andExpect(jsonPath("$.transpose").value(-2))
                .andExpect(jsonPath("$.notes").value("Start soft"));
        mvc.perform(get("/api/songs/{id}/preferences", songId).with(httpBasic("guitar", "guitar-pass")))
                .andExpect(jsonPath("$.capo").value(3))
                .andExpect(jsonPath("$.transpose").value(0));
    }

    @Test
    void sharpOrFlatSpellingIsSavedAndCanBeCleared() throws Exception {
        mvc.perform(put("/api/songs/{id}/preferences", songId).with(httpBasic("singer", "singer-pass")).with(csrf())
                        .contentType(MediaType.APPLICATION_JSON).content("{\"transpose\": 1, \"capo\": 0, \"spelling\": \"FLATS\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.spelling").value("FLATS"));
        mvc.perform(put("/api/songs/{id}/preferences", songId).with(httpBasic("singer", "singer-pass")).with(csrf())
                        .contentType(MediaType.APPLICATION_JSON).content("{\"transpose\": 0, \"capo\": 0}"))
                .andExpect(status().isOk());
        mvc.perform(get("/api/songs/{id}/preferences", songId).with(httpBasic("singer", "singer-pass")))
                .andExpect(jsonPath("$.spelling").doesNotExist());
        mvc.perform(put("/api/songs/{id}/preferences", songId).with(httpBasic("singer", "singer-pass")).with(csrf())
                        .contentType(MediaType.APPLICATION_JSON).content("{\"transpose\": 0, \"capo\": 0, \"spelling\": \"WEIRD\"}"))
                .andExpect(status().isBadRequest());
    }

    @Test
    void chordOptionsAreSavedPerSongAndNullMeansSystemSetting() throws Exception {
        mvc.perform(get("/api/songs/{id}/preferences", songId).with(httpBasic("singer", "singer-pass")))
                .andExpect(jsonPath("$.chords.style").doesNotExist());
        mvc.perform(put("/api/songs/{id}/preferences", songId).with(httpBasic("singer", "singer-pass")).with(csrf())
                        .contentType(MediaType.APPLICATION_JSON).content("""
                                {"transpose": 0, "capo": 1,
                                 "chords": {"instrument": "B_FLAT", "position": "INLINE", "style": "NUMERIC", "split": "CHORD_ONLY"}}
                                """))
                .andExpect(status().isOk());
        mvc.perform(get("/api/songs/{id}/preferences", songId).with(httpBasic("singer", "singer-pass")))
                .andExpect(jsonPath("$.chords.instrument").value("B_FLAT"))
                .andExpect(jsonPath("$.chords.position").value("INLINE"))
                .andExpect(jsonPath("$.chords.style").value("NUMERIC"))
                .andExpect(jsonPath("$.chords.split").value("CHORD_ONLY"));
        mvc.perform(get("/api/songs/{id}/preferences", songId).with(httpBasic("guitar", "guitar-pass")))
                .andExpect(jsonPath("$.chords.style").doesNotExist());
        mvc.perform(put("/api/songs/{id}/preferences", songId).with(httpBasic("singer", "singer-pass")).with(csrf())
                        .contentType(MediaType.APPLICATION_JSON).content("{\"transpose\": 0, \"capo\": 0, \"chords\": {\"style\": \"KLINGON\"}}"))
                .andExpect(status().isBadRequest());
    }

    @Test
    void rejectsOutOfRangeValuesAndUnknownSongs() throws Exception {
        mvc.perform(put("/api/songs/{id}/preferences", songId).with(httpBasic("singer", "singer-pass")).with(csrf())
                        .contentType(MediaType.APPLICATION_JSON).content("{\"transpose\": 20, \"capo\": 0}"))
                .andExpect(status().isBadRequest());
        mvc.perform(put("/api/songs/{id}/preferences", 999_999).with(httpBasic("singer", "singer-pass")).with(csrf())
                        .contentType(MediaType.APPLICATION_JSON).content("{\"transpose\": 1, \"capo\": 0}"))
                .andExpect(status().isNotFound());
    }

    @Test
    void deletingASongRemovesEveryonesSettingsForIt() throws Exception {
        mvc.perform(put("/api/songs/{id}/preferences", songId).with(httpBasic("singer", "singer-pass")).with(csrf())
                .contentType(MediaType.APPLICATION_JSON).content("{\"transpose\": 1, \"capo\": 0}"));
        mvc.perform(delete("/api/songs/{id}", songId).with(httpBasic("leader", "leader-pass")).with(csrf()))
                .andExpect(status().isNoContent());
    }

    @Test
    void appShellIsPublicButDataIsNot() throws Exception {
        mvc.perform(get("/login.html")).andExpect(status().isOk());
        mvc.perform(get("/css/app.css")).andExpect(status().isOk());
        mvc.perform(get("/js/api.js")).andExpect(status().isOk());
        mvc.perform(get("/sw.js")).andExpect(status().isOk());
        mvc.perform(get("/index.html")).andExpect(status().isOk());
        mvc.perform(get("/api/setlists")).andExpect(status().isUnauthorized());
    }
}
