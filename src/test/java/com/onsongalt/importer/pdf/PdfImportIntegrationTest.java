package com.onsongalt.importer.pdf;

import com.jayway.jsonpath.JsonPath;
import com.onsongalt.user.Role;
import com.onsongalt.user.UserService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.ObjectMapper;

import java.util.List;
import java.util.Map;

import static org.hamcrest.Matchers.hasSize;
import static org.hamcrest.Matchers.startsWith;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.httpBasic;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@AutoConfigureMockMvc
@Transactional
class PdfImportIntegrationTest {

    @Autowired
    private MockMvc mvc;
    @Autowired
    private UserService userService;

    @BeforeEach
    void setUp() {
        userService.create("leader", null, "leader-pass", Role.LEADER);
        userService.create("member", null, "member-pass", Role.MEMBER);
    }

    @Test
    void previewThenImportTheConfirmedSongs() throws Exception {
        MockMultipartFile pdf = new MockMultipartFile("file", "hymns.pdf", "application/pdf", PdfSongExtractorTest.hymnBook());

        String preview = mvc.perform(multipart("/api/songs/import/pdf").file(pdf)
                        .with(httpBasic("leader", "leader-pass")).with(csrf()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$", hasSize(2)))
                .andExpect(jsonPath("$[0].title").value("O little town of Bethlehem"))
                .andExpect(jsonPath("$[0].source", startsWith("{title: O little town of Bethlehem}")))
                .andExpect(jsonPath("$[0].existingSongId").doesNotExist())
                .andReturn().getResponse().getContentAsString();
        List<String> sources = JsonPath.read(preview, "$[*].source");

        String body = new ObjectMapper().writeValueAsString(Map.of("sources", sources));
        mvc.perform(post("/api/songs/import/batch").with(httpBasic("leader", "leader-pass")).with(csrf())
                        .contentType(MediaType.APPLICATION_JSON).content(body))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].status").value("CREATED"))
                .andExpect(jsonPath("$[1].status").value("CREATED"));

        // Previewing again flags both as already in the library.
        mvc.perform(multipart("/api/songs/import/pdf").file(pdf).with(httpBasic("leader", "leader-pass")).with(csrf()))
                .andExpect(jsonPath("$[0].existingSongId").isNumber())
                .andExpect(jsonPath("$[1].existingSongId").isNumber());
    }

    @Test
    void membersCannotImportAndBadPdfsGetAClearError() throws Exception {
        MockMultipartFile junk = new MockMultipartFile("file", "x.pdf", "application/pdf", "nope".getBytes());
        mvc.perform(multipart("/api/songs/import/pdf").file(junk).with(httpBasic("member", "member-pass")).with(csrf()))
                .andExpect(status().isForbidden());
        mvc.perform(multipart("/api/songs/import/pdf").file(junk).with(httpBasic("leader", "leader-pass")).with(csrf()))
                .andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.detail").exists());
    }
}
