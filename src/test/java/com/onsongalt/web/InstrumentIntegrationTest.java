package com.onsongalt.web;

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
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@AutoConfigureMockMvc
@Transactional
class InstrumentIntegrationTest {

    @Autowired
    private MockMvc mvc;
    @Autowired
    private UserService userService;

    @BeforeEach
    void setUp() {
        userService.create("sax", null, "sax-pass-1", Role.MEMBER);
        userService.create("keys", null, "keys-pass-1", Role.MEMBER);
    }

    private void setInstrument(String user, String password, String body, int expectedStatus) throws Exception {
        mvc.perform(put("/api/me/instrument").with(httpBasic(user, password)).with(csrf())
                        .contentType(MediaType.APPLICATION_JSON).content(body))
                .andExpect(status().is(expectedStatus));
    }

    @Test
    void concertPitchUntilChosen() throws Exception {
        mvc.perform(get("/api/me").with(httpBasic("sax", "sax-pass-1")))
                .andExpect(jsonPath("$.instrument").value("OFF"));
    }

    @Test
    void eachUserHasTheirOwnInstrument() throws Exception {
        setInstrument("sax", "sax-pass-1", "{\"instrument\": \"E_FLAT\"}", 200);

        mvc.perform(get("/api/me").with(httpBasic("sax", "sax-pass-1")))
                .andExpect(jsonPath("$.instrument").value("E_FLAT"));
        mvc.perform(get("/api/me").with(httpBasic("keys", "keys-pass-1")))
                .andExpect(jsonPath("$.instrument").value("OFF"));
    }

    @Test
    void backToConcertPitch() throws Exception {
        setInstrument("sax", "sax-pass-1", "{\"instrument\": \"B_FLAT\"}", 200);
        setInstrument("sax", "sax-pass-1", "{\"instrument\": \"OFF\"}", 200);

        mvc.perform(get("/api/me").with(httpBasic("sax", "sax-pass-1")))
                .andExpect(jsonPath("$.instrument").value("OFF"));
    }

    @Test
    void rejectsMissingOrUnknownInstrument() throws Exception {
        setInstrument("sax", "sax-pass-1", "{}", 400);
        setInstrument("sax", "sax-pass-1", "{\"instrument\": \"KAZOO\"}", 400);
    }
}
