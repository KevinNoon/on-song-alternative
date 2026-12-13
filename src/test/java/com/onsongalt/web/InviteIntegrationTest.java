package com.onsongalt.web;

import com.jayway.jsonpath.JsonPath;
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

import static org.hamcrest.Matchers.hasSize;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.httpBasic;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@AutoConfigureMockMvc
@Transactional
class InviteIntegrationTest {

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
    void inviteeCreatesTheirOwnLoginOnce() throws Exception {
        String token = createInvite("{\"role\": \"MEMBER\", \"displayName\": \"Alex\"}");

        mvc.perform(get("/api/public/invites/{t}", token))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.role").value("MEMBER"))
                .andExpect(jsonPath("$.displayName").value("Alex"));
        mvc.perform(get("/api/invites").with(leader())).andExpect(jsonPath("$", hasSize(1)));

        mvc.perform(post("/api/public/invites/{t}", token).with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"username\": \"alex\", \"password\": \"alex-pass-1\"}"))
                .andExpect(status().isCreated());
        mvc.perform(get("/api/me").with(httpBasic("alex", "alex-pass-1")))
                .andExpect(jsonPath("$.displayName").value("Alex"))
                .andExpect(jsonPath("$.role").value("MEMBER"));

        mvc.perform(post("/api/public/invites/{t}", token).with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"username\": \"again\", \"password\": \"again-pass\"}"))
                .andExpect(status().isGone());
        mvc.perform(get("/api/invites").with(leader())).andExpect(jsonPath("$", hasSize(0)));
    }

    @Test
    void takenUsernameDoesNotUseUpTheInvite() throws Exception {
        String token = createInvite("{\"role\": \"MEMBER\"}");
        mvc.perform(post("/api/public/invites/{t}", token).with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"username\": \"member\", \"password\": \"whatever1\"}"))
                .andExpect(status().isConflict());
        mvc.perform(get("/api/public/invites/{t}", token)).andExpect(status().isOk());
    }

    @Test
    void onlyLeadersManageInvitesAndRevokedLinksStopWorking() throws Exception {
        mvc.perform(post("/api/invites").with(member()).with(csrf())
                        .contentType(MediaType.APPLICATION_JSON).content("{\"role\": \"LEADER\"}"))
                .andExpect(status().isForbidden());

        String body = mvc.perform(post("/api/invites").with(leader()).with(csrf())
                        .contentType(MediaType.APPLICATION_JSON).content("{\"role\": \"MEMBER\"}"))
                .andReturn().getResponse().getContentAsString();
        Number id = JsonPath.read(body, "$.id");
        String token = JsonPath.read(body, "$.token");
        mvc.perform(delete("/api/invites/{id}", id.longValue()).with(leader()).with(csrf()))
                .andExpect(status().isNoContent());
        mvc.perform(get("/api/public/invites/{t}", token)).andExpect(status().isGone());
    }

    @Test
    void unknownTokenIsGone() throws Exception {
        mvc.perform(get("/api/public/invites/not-a-real-token")).andExpect(status().isGone());
    }

    private String createInvite(String json) throws Exception {
        String body = mvc.perform(post("/api/invites").with(leader()).with(csrf())
                        .contentType(MediaType.APPLICATION_JSON).content(json))
                .andExpect(status().isCreated())
                .andReturn().getResponse().getContentAsString();
        return JsonPath.read(body, "$.token");
    }

    private static org.springframework.test.web.servlet.request.RequestPostProcessor leader() {
        return httpBasic("leader", "leader-pass");
    }

    private static org.springframework.test.web.servlet.request.RequestPostProcessor member() {
        return httpBasic("member", "member-pass");
    }
}
