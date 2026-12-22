package com.onsongalt.web;

import com.jayway.jsonpath.JsonPath;
import com.onsongalt.song.SongService;
import com.onsongalt.user.Role;
import com.onsongalt.user.UserService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.core.io.ClassPathResource;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.transaction.annotation.Transactional;

import java.nio.charset.StandardCharsets;

import static org.hamcrest.Matchers.contains;
import static org.hamcrest.Matchers.containsInAnyOrder;
import static org.hamcrest.Matchers.hasSize;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.httpBasic;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@AutoConfigureMockMvc
@Transactional
class ScoreIntegrationTest {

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
        userService.create("pianist", null, "pianist-pass", Role.MEMBER);
        songId = songService.create("{title: Grace}\n{key: G}\n[G]La", null, "leader").getId();
    }

    private static byte[] pdf(String body) {
        return ("%PDF-1.7\n" + body).getBytes(StandardCharsets.US_ASCII);
    }

    private ResultActions upload(String name, byte[] content, String key) throws Exception {
        var request = multipart("/api/songs/{id}/scores", songId)
                .file(new MockMultipartFile("file", name, MediaType.APPLICATION_OCTET_STREAM_VALUE, content));
        if (key != null) {
            request.param("key", key);
        }
        return mvc.perform(request.with(httpBasic("leader", "leader-pass")).with(csrf()));
    }

    private ResultActions song() throws Exception {
        return mvc.perform(get("/api/songs/{id}", songId).with(httpBasic("pianist", "pianist-pass"))).andExpect(status().isOk());
    }

    @Test
    void musicXmlIsKeptWithTheSongAndReadableByMembers() throws Exception {
        byte[] file = new ClassPathResource("scores/amazing-grace.musicxml").getContentAsByteArray();
        String created = upload("grace.musicxml", file, null).andExpect(status().isCreated())
                .andReturn().getResponse().getContentAsString();
        int scoreId = JsonPath.read(created, "$.id");

        song().andExpect(jsonPath("$.scores", hasSize(1)))
                .andExpect(jsonPath("$.scores[0].kind").value("MUSICXML"))
                .andExpect(jsonPath("$.scores[0].fifths").value(1));
        mvc.perform(get("/api/songs/{id}/scores/{score}", songId, scoreId).with(httpBasic("pianist", "pianist-pass")))
                .andExpect(status().isOk())
                .andExpect(content().bytes(file));

        upload("grace-2.musicxml", file, null).andExpect(status().isCreated());
        song().andExpect(jsonPath("$.scores[*].fileName", contains("grace-2.musicxml")));
    }

    @Test
    void keepsOnePdfPerKey() throws Exception {
        upload("g.pdf", pdf("g"), "G").andExpect(status().isCreated());
        upload("cis.pdf", pdf("c#"), "C#").andExpect(status().isCreated());
        upload("des.pdf", pdf("db"), "Db").andExpect(status().isCreated());
        song().andExpect(jsonPath("$.scores[*].fileName", containsInAnyOrder("g.pdf", "des.pdf")));
    }

    @Test
    void refusesPdfWithoutAKeyAndUnknownFiles() throws Exception {
        upload("g.pdf", pdf("g"), null).andExpect(status().isUnprocessableContent());
        upload("g.pdf", pdf("g"), "H").andExpect(status().isUnprocessableContent());
        upload("song.txt", "hello".getBytes(StandardCharsets.UTF_8), null).andExpect(status().isUnprocessableContent());
        upload("empty.pdf", new byte[0], "G").andExpect(status().isUnprocessableContent());
    }

    @Test
    void setlistBundleListsScores() throws Exception {
        upload("g.pdf", pdf("g"), "G").andExpect(status().isCreated());
        String setlist = mvc.perform(post("/api/setlists").with(httpBasic("leader", "leader-pass")).with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"name\":\"Sunday\",\"items\":[{\"songId\":" + songId + ",\"transpose\":2}]}"))
                .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString();
        int setlistId = JsonPath.read(setlist, "$.id");
        mvc.perform(get("/api/setlists/{id}/offline", setlistId).with(httpBasic("pianist", "pianist-pass")))
                .andExpect(jsonPath("$.items[0].song.scores[0].key").value("G"));
    }

    @Test
    void onlyLeadersChangeScoresAndIdsBelongToTheirSong() throws Exception {
        String created = upload("g.pdf", pdf("g"), "G").andReturn().getResponse().getContentAsString();
        int scoreId = JsonPath.read(created, "$.id");
        mvc.perform(multipart("/api/songs/{id}/scores", songId).file("file", pdf("x")).param("key", "A")
                .with(httpBasic("pianist", "pianist-pass")).with(csrf())).andExpect(status().isForbidden());
        mvc.perform(delete("/api/songs/{id}/scores/{score}", songId, scoreId)
                .with(httpBasic("pianist", "pianist-pass")).with(csrf())).andExpect(status().isForbidden());
        mvc.perform(get("/api/songs/{id}/scores/{score}", songId + 1, scoreId).with(httpBasic("pianist", "pianist-pass")))
                .andExpect(status().isNotFound());

        mvc.perform(delete("/api/songs/{id}/scores/{score}", songId, scoreId)
                .with(httpBasic("leader", "leader-pass")).with(csrf())).andExpect(status().isNoContent());
        song().andExpect(jsonPath("$.scores", hasSize(0)));
    }
}
