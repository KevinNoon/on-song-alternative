package com.onsongalt.security;

import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.security.config.Customizer;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.crypto.factory.PasswordEncoderFactories;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.authentication.HttpStatusEntryPoint;
import org.springframework.security.web.servlet.util.matcher.PathPatternRequestMatcher;

@Configuration(proxyBeanMethods = false)
public class SecurityConfig {

    private static final String LEADER = "LEADER";

    @Bean
    SecurityFilterChain securityFilterChain(HttpSecurity http) throws Exception {
        http
                .authorizeHttpRequests(auth -> auth
                        // The app shell holds no data; it is public so the service worker can cache it.
                        .requestMatchers("/", "/index.html", "/login.html", "/invite.html", "/api/public/**", "/css/**", "/js/**", "/fonts/**", "/vendor/**", "/icons/**",
                                "/manifest.webmanifest", "/sw.js", "/api/csrf", "/actuator/health", "/error").permitAll()
                        .requestMatchers("/api/songs/*/preferences", "/api/songs/*/annotations").authenticated()
                        .requestMatchers(HttpMethod.GET, "/api/songs/**").authenticated()
                        .requestMatchers("/api/songs/**").hasRole(LEADER)
                        .requestMatchers(HttpMethod.GET, "/api/setlists/**").authenticated()
                        .requestMatchers("/api/setlists/**").hasRole(LEADER)
                        .requestMatchers("/api/users/**", "/api/invites/**").hasRole(LEADER)
                        .anyRequest().authenticated())
                .formLogin(form -> form
                        .loginPage("/login.html")
                        .loginProcessingUrl("/login")
                        .failureUrl("/login.html?error")
                        .defaultSuccessUrl("/", true)
                        .permitAll())
                .httpBasic(Customizer.withDefaults())
                .logout(logout -> logout.logoutSuccessUrl("/login.html?logout"))
                .csrf(csrf -> csrf.spa())
                // API clients get a 401 instead of a redirect to the login page.
                .exceptionHandling(ex -> ex.defaultAuthenticationEntryPointFor(
                        new HttpStatusEntryPoint(HttpStatus.UNAUTHORIZED),
                        PathPatternRequestMatcher.withDefaults().matcher("/api/**")));
        return http.build();
    }

    @Bean
    PasswordEncoder passwordEncoder() {
        return PasswordEncoderFactories.createDelegatingPasswordEncoder();
    }
}
