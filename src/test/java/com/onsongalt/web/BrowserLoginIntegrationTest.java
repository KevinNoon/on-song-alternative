package com.onsongalt.web;

import com.onsongalt.user.Role;
import com.onsongalt.user.UserService;
import jakarta.servlet.http.Cookie;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.transaction.annotation.Transactional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.redirectedUrl;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * Exercises the real browser CSRF flow. Uses its own application context because spring-security-test's
 * {@code csrf()} post-processor, used by other tests, swaps the token repository in the shared context.
 */
@SpringBootTest(properties = "chordbook.test.context=browser-login")
@AutoConfigureMockMvc
@Transactional
class BrowserLoginIntegrationTest {

    @Autowired
    private MockMvc mvc;
    @Autowired
    private UserService userService;

    @BeforeEach
    void setUp() {
        userService.create("singer", null, "singer-pass", Role.MEMBER);
    }

    @Test
    void browserLoginFlowUsesCsrfCookieFromApiCsrf() throws Exception {
        MvcResult csrfResult = mvc.perform(get("/api/csrf")).andExpect(status().isNoContent()).andReturn();
        String setCookie = String.join(";", csrfResult.getResponse().getHeaders("Set-Cookie"));
        assertThat(setCookie).contains("XSRF-TOKEN=");
        String token = setCookie.replaceAll(".*XSRF-TOKEN=([^;]*).*", "$1");
        Cookie xsrf = new Cookie("XSRF-TOKEN", token);

        mvc.perform(post("/login").cookie(xsrf).header("X-XSRF-TOKEN", xsrf.getValue())
                        .param("username", "singer").param("password", "singer-pass"))
                .andExpect(redirectedUrl("/"));
        mvc.perform(post("/login").cookie(xsrf).header("X-XSRF-TOKEN", xsrf.getValue())
                        .param("username", "singer").param("password", "nope"))
                .andExpect(redirectedUrl("/login.html?error"));
        mvc.perform(post("/login").param("username", "singer").param("password", "singer-pass"))
                .andExpect(status().isForbidden());
    }
}
