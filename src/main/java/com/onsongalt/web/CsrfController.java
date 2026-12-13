package com.onsongalt.web;

import org.springframework.http.ResponseEntity;
import org.springframework.security.web.csrf.CsrfToken;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * Touches the deferred CSRF token so Spring Security writes the XSRF-TOKEN cookie.
 * Public so the login page can obtain a token before the user signs in.
 */
@RestController
class CsrfController {

    @GetMapping("/api/csrf")
    ResponseEntity<Void> csrf(CsrfToken token) {
        token.getToken();
        return ResponseEntity.noContent().build();
    }
}
