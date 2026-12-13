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
import org.springframework.test.web.servlet.request.RequestPostProcessor;
import org.springframework.transaction.annotation.Transactional;

import static org.hamcrest.Matchers.hasSize;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.httpBasic;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@AutoConfigureMockMvc
@Transactional
class SetlistIntegrationTest {

    @Autowired
    private MockMvc mvc;
    @Autowired
    private UserService userService;
    @Autowired
    private SongService songService;

    private long first;
    private long second;

    @BeforeEach
    void setUp() {
        userService.create("leader", null, "leader-pass", Role.LEADER);
        userService.create("member", null, "member-pass", Role.MEMBER);
        first = songService.create("{title: Opener}\n{key: G}\n[G]Go", null, "leader").getId();
        second = songService.create("{title: Closer}\n{key: E}\n[E]End", null, "leader").getId();
    }

    @Test
    void leaderBuildsReordersAndMemberReads() throws Exception {
        String location = mvc.perform(post("/api/setlists").with(leader()).with(csrf())
                        .contentType(MediaType.APPLICATION_JSON).content(body("Sunday", first, second)))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.items[0].song.title").value("Opener"))
                .andExpect(jsonPath("$.items[0].transpose").value(2))
                .andReturn().getResponse().getHeader("Location");

        mvc.perform(put(location).with(leader()).with(csrf())
                        .contentType(MediaType.APPLICATION_JSON).content(body("Sunday AM", second, first)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.name").value("Sunday AM"))
                .andExpect(jsonPath("$.items[0].song.title").value("Closer"));

        mvc.perform(get(location).with(member()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.items", hasSize(2)))
                .andExpect(jsonPath("$.items[1].song.title").value("Opener"));
        mvc.perform(get("/api/setlists").with(member()))
                .andExpect(jsonPath("$[0].songCount").value(2));
    }

    @Test
    void membersCannotEditSetlists() throws Exception {
        mvc.perform(post("/api/setlists").with(member()).with(csrf())
                        .contentType(MediaType.APPLICATION_JSON).content(body("Nope", first)))
                .andExpect(status().isForbidden());
    }

    @Test
    void offlineBundleHasChartsAndTheCallersOwnSettings() throws Exception {
        String location = mvc.perform(post("/api/setlists").with(leader()).with(csrf())
                        .contentType(MediaType.APPLICATION_JSON).content(body("Gig", first, second)))
                .andReturn().getResponse().getHeader("Location");
        mvc.perform(put("/api/songs/{id}/preferences", first).with(member()).with(csrf())
                .contentType(MediaType.APPLICATION_JSON).content("{\"transpose\": 0, \"capo\": 3}"));

        mvc.perform(get(location + "/offline").with(member()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.items", hasSize(2)))
                .andExpect(jsonPath("$.items[0].song.sheet.sections[0].lines[0].segments[0].chord").value("G"))
                .andExpect(jsonPath("$.items[0].preferences.capo").value(3))
                .andExpect(jsonPath("$.items[1].preferences.capo").value(0));
    }

    @Test
    void rejectsUnknownSongsAndDeletedSongsDropOut() throws Exception {
        mvc.perform(post("/api/setlists").with(leader()).with(csrf())
                        .contentType(MediaType.APPLICATION_JSON).content(body("Bad", first, 999_999)))
                .andExpect(status().isUnprocessableContent());

        String location = mvc.perform(post("/api/setlists").with(leader()).with(csrf())
                        .contentType(MediaType.APPLICATION_JSON).content(body("Gig", first, second)))
                .andReturn().getResponse().getHeader("Location");
        mvc.perform(delete("/api/songs/{id}", second).with(leader()).with(csrf())).andExpect(status().isNoContent());

        mvc.perform(get(location).with(member())).andExpect(jsonPath("$.items", hasSize(1)));
    }

    @Test
    void unknownSetlistIs404() throws Exception {
        mvc.perform(get("/api/setlists/424242").with(member())).andExpect(status().isNotFound());
    }

    private static String body(String name, long... songIds) {
        StringBuilder items = new StringBuilder();
        for (int i = 0; i < songIds.length; i++) {
            if (i > 0) items.append(',');
            items.append("{\"songId\":").append(songIds[i]).append(",\"transpose\":").append(i == 0 ? 2 : 0)
                    .append(",\"notes\":\"x").append(i).append("\"}");
        }
        return "{\"name\":\"" + name + "\",\"eventDate\":\"2026-12-20\",\"items\":[" + items + "]}";
    }

    private static RequestPostProcessor leader() {
        return httpBasic("leader", "leader-pass");
    }

    private static RequestPostProcessor member() {
        return httpBasic("member", "member-pass");
    }
}
