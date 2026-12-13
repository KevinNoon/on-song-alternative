package com.onsongalt.web;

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
import org.springframework.transaction.annotation.Transactional;

import static org.hamcrest.Matchers.hasSize;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.httpBasic;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/** End-to-end through security, controllers, services and the Flyway schema. */
@SpringBootTest
@AutoConfigureMockMvc
@Transactional
class SongApiIntegrationTest {

    private static final String SONG = """
            {"source": "{title: Test Song}\\n{key: E}\\n{c: Chorus}\\n[E]Sing it"}
            """;

    @Autowired
    private MockMvc mvc;

    @Autowired
    private UserService userService;

    @BeforeEach
    void users() {
        userService.create("leader", "Leader", "leader-pass", Role.LEADER);
        userService.create("member", "Member", "member-pass", Role.MEMBER);
    }

    @Test
    void anonymousApiCallsGet401NotARedirect() throws Exception {
        mvc.perform(get("/api/songs")).andExpect(status().isUnauthorized());
    }

    @Test
    void leaderCreatesAndMemberReadsParsedSong() throws Exception {
        String location = mvc.perform(post("/api/songs").with(leader()).with(csrf())
                        .contentType(MediaType.APPLICATION_JSON).content(SONG))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.title").value("Test Song"))
                .andReturn().getResponse().getHeader("Location");

        mvc.perform(get(location).with(member()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.key").value("E"))
                .andExpect(jsonPath("$.sheet.sections[0].type").value("CHORUS"))
                .andExpect(jsonPath("$.sheet.sections[0].lines[0].segments[0].chord").value("E"));

        mvc.perform(get("/api/songs").param("q", "test").with(member()))
                .andExpect(jsonPath("$.items", hasSize(1)))
                .andExpect(jsonPath("$.totalItems").value(1));
    }

    @Test
    void membersCannotChangeTheLibrary() throws Exception {
        mvc.perform(post("/api/songs").with(member()).with(csrf())
                        .contentType(MediaType.APPLICATION_JSON).content(SONG))
                .andExpect(status().isForbidden());
        mvc.perform(delete("/api/songs/1").with(member()).with(csrf()))
                .andExpect(status().isForbidden());
    }

    @Test
    void writesWithoutCsrfTokenAreRejected() throws Exception {
        mvc.perform(post("/api/songs").with(leader())
                        .contentType(MediaType.APPLICATION_JSON).content(SONG))
                .andExpect(status().isForbidden());
    }

    @Test
    void validationAndDomainErrorsReturnProblemDetails() throws Exception {
        mvc.perform(post("/api/songs").with(leader()).with(csrf())
                        .contentType(MediaType.APPLICATION_JSON).content("{\"source\": \"\"}"))
                .andExpect(status().isBadRequest());

        mvc.perform(post("/api/songs").with(leader()).with(csrf())
                        .contentType(MediaType.APPLICATION_JSON).content("{\"source\": \"[C]no title\"}"))
                .andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.detail").exists());

        mvc.perform(get("/api/songs/999999").with(member()))
                .andExpect(status().isNotFound())
                .andExpect(header().string("Content-Type", MediaType.APPLICATION_PROBLEM_JSON_VALUE));
    }

    @Test
    void importsSongSelectFilesAndFlagsDuplicates() throws Exception {
        byte[] chordPro = new ClassPathResource("songselect/amazing-grace.chordpro").getContentAsByteArray();

        mvc.perform(multipart("/api/songs/import")
                        .file(new MockMultipartFile("files", "amazing-grace.chordpro", "text/plain", chordPro))
                        .file(new MockMultipartFile("files", "again.chordpro", "text/plain", chordPro))
                        .file(new MockMultipartFile("files", "scan.pdf", "application/pdf", new byte[]{1}))
                        .with(leader()).with(csrf()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].status").value("CREATED"))
                .andExpect(jsonPath("$[0].title").value("Amazing Grace"))
                .andExpect(jsonPath("$[1].status").value("DUPLICATE"))
                .andExpect(jsonPath("$[2].status").value("FAILED"));
    }

    @Test
    void leaderManagesUsersButMembersCannot() throws Exception {
        String body = """
                {"username": "drummer", "password": "long-enough", "role": "MEMBER"}
                """;
        mvc.perform(post("/api/users").with(member()).with(csrf())
                        .contentType(MediaType.APPLICATION_JSON).content(body))
                .andExpect(status().isForbidden());
        mvc.perform(post("/api/users").with(leader()).with(csrf())
                        .contentType(MediaType.APPLICATION_JSON).content(body))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.username").value("drummer"));

        mvc.perform(get("/api/me").with(httpBasic("drummer", "long-enough")))
                .andExpect(jsonPath("$.role").value("MEMBER"));
    }

    @Test
    void leaderChangesRolesAndResetsPasswords() throws Exception {
        long memberId = userService.byUsername("member").getId();
        mvc.perform(put("/api/users/{id}", memberId).with(leader()).with(csrf())
                        .contentType(MediaType.APPLICATION_JSON).content("{\"role\": \"LEADER\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.role").value("LEADER"));
        mvc.perform(put("/api/users/{id}/password", memberId).with(leader()).with(csrf())
                        .contentType(MediaType.APPLICATION_JSON).content("{\"password\": \"reset-pass-1\"}"))
                .andExpect(status().isNoContent());
        mvc.perform(get("/api/me").with(httpBasic("member", "reset-pass-1"))).andExpect(status().isOk());
    }

    @Test
    void bootstrapCreatedTheFirstLeader() throws Exception {
        mvc.perform(get("/api/me").with(httpBasic("admin", "bootstrap-pass")))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.role").value("LEADER"));
    }

    private static org.springframework.test.web.servlet.request.RequestPostProcessor leader() {
        return httpBasic("leader", "leader-pass");
    }

    private static org.springframework.test.web.servlet.request.RequestPostProcessor member() {
        return httpBasic("member", "member-pass");
    }
}
