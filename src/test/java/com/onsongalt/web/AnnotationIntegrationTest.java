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
class AnnotationIntegrationTest {

    private static final String DRAWING = "{\"v\":1,\"width\":800,\"items\":[{\"t\":\"text\",\"x\":10,\"y\":20,\"text\":\"CAPO 1\"}]}";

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
        songId = songService.create("{title: Marks}\n{key: G}\n[G]La", null, "leader").getId();
    }

    @Test
    void eachUserKeepsTheirOwnAnnotations() throws Exception {
        mvc.perform(get("/api/songs/{id}/annotations", songId).with(httpBasic("singer", "singer-pass")))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data").doesNotExist());

        mvc.perform(put("/api/songs/{id}/annotations", songId).with(httpBasic("singer", "singer-pass")).with(csrf())
                        .contentType(MediaType.APPLICATION_JSON).content("{\"data\": " + quote(DRAWING) + "}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.updatedAt").exists());

        mvc.perform(get("/api/songs/{id}/annotations", songId).with(httpBasic("singer", "singer-pass")))
                .andExpect(jsonPath("$.data").value(DRAWING));
        mvc.perform(get("/api/songs/{id}/annotations", songId).with(httpBasic("leader", "leader-pass")))
                .andExpect(jsonPath("$.data").doesNotExist());
    }

    @Test
    void savingAgainReplacesAndDeleteClears() throws Exception {
        for (String text : new String[] {"{\"v\":1}", "{\"v\":2}"}) {
            mvc.perform(put("/api/songs/{id}/annotations", songId).with(httpBasic("singer", "singer-pass")).with(csrf())
                            .contentType(MediaType.APPLICATION_JSON).content("{\"data\": " + quote(text) + "}"))
                    .andExpect(status().isOk());
        }
        mvc.perform(get("/api/songs/{id}/annotations", songId).with(httpBasic("singer", "singer-pass")))
                .andExpect(jsonPath("$.data").value("{\"v\":2}"));
        mvc.perform(delete("/api/songs/{id}/annotations", songId).with(httpBasic("singer", "singer-pass")).with(csrf()))
                .andExpect(status().isNoContent());
        mvc.perform(get("/api/songs/{id}/annotations", songId).with(httpBasic("singer", "singer-pass")))
                .andExpect(jsonPath("$.data").doesNotExist());
    }

    @Test
    void rejectsEmptyDataAndUnknownSongs() throws Exception {
        mvc.perform(put("/api/songs/{id}/annotations", songId).with(httpBasic("singer", "singer-pass")).with(csrf())
                        .contentType(MediaType.APPLICATION_JSON).content("{\"data\": \"\"}"))
                .andExpect(status().isBadRequest());
        mvc.perform(put("/api/songs/{id}/annotations", 999_999).with(httpBasic("singer", "singer-pass")).with(csrf())
                        .contentType(MediaType.APPLICATION_JSON).content("{\"data\": \"{}\"}"))
                .andExpect(status().isNotFound());
    }

    @Test
    void deletingASongRemovesItsAnnotations() throws Exception {
        mvc.perform(put("/api/songs/{id}/annotations", songId).with(httpBasic("singer", "singer-pass")).with(csrf())
                .contentType(MediaType.APPLICATION_JSON).content("{\"data\": \"{}\"}"));
        mvc.perform(delete("/api/songs/{id}", songId).with(httpBasic("leader", "leader-pass")).with(csrf()))
                .andExpect(status().isNoContent());
    }

    private static String quote(String json) {
        return "\"" + json.replace("\\", "\\\\").replace("\"", "\\\"") + "\"";
    }
}
