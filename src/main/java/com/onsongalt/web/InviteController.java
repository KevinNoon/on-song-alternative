package com.onsongalt.web;

import com.onsongalt.invite.Invite;
import com.onsongalt.invite.InviteService;
import com.onsongalt.user.Role;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import java.security.Principal;
import java.time.Instant;
import java.util.List;

/**
 * Leaders create single-use invite links; the person invited opens the link and picks their own login.
 * The invite page builds the link from its own origin, so no public URL needs configuring.
 */
@RestController
class InviteController {

    private final InviteService inviteService;

    InviteController(InviteService inviteService) {
        this.inviteService = inviteService;
    }

    record CreateInviteRequest(@NotNull Role role, @Size(max = 100) String displayName) {
    }

    record CreatedInvite(long id, String token, Role role, String displayName, Instant expiresAt) {
    }

    record PendingInvite(long id, Role role, String displayName, String createdBy, Instant expiresAt) {
        static PendingInvite of(Invite i) {
            return new PendingInvite(i.getId(), i.getRole(), i.getDisplayName(), i.getCreatedBy(), i.getExpiresAt());
        }
    }

    record InviteInfo(Role role, String displayName, Instant expiresAt) {
    }

    record AcceptRequest(
            @NotBlank @Size(max = 50) @Pattern(regexp = "[A-Za-z0-9._-]+") String username,
            @Size(max = 100) String displayName,
            @NotBlank @Size(min = 8, max = 128) String password) {
    }

    record Accepted(String username) {
    }

    @PostMapping("/api/invites")
    @ResponseStatus(HttpStatus.CREATED)
    CreatedInvite create(@Valid @RequestBody CreateInviteRequest request, Principal principal) {
        InviteService.Created created = inviteService.create(request.role(), request.displayName(), principal.getName());
        Invite i = created.invite();
        return new CreatedInvite(i.getId(), created.token(), i.getRole(), i.getDisplayName(), i.getExpiresAt());
    }

    @GetMapping("/api/invites")
    List<PendingInvite> pending() {
        return inviteService.pending().stream().map(PendingInvite::of).toList();
    }

    @DeleteMapping("/api/invites/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void revoke(@PathVariable long id) {
        inviteService.revoke(id);
    }

    // ----- public, token-authenticated -----

    @GetMapping("/api/public/invites/{token}")
    InviteInfo info(@PathVariable String token) {
        Invite i = inviteService.lookup(token);
        return new InviteInfo(i.getRole(), i.getDisplayName(), i.getExpiresAt());
    }

    @PostMapping("/api/public/invites/{token}")
    @ResponseStatus(HttpStatus.CREATED)
    Accepted accept(@PathVariable String token, @Valid @RequestBody AcceptRequest request) {
        return new Accepted(inviteService.accept(token, request.username(), request.displayName(), request.password())
                .getUsername());
    }
}
