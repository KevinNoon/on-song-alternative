package com.onsongalt.web;

import com.onsongalt.preference.ChordOptions;
import com.onsongalt.user.AppUser;
import com.onsongalt.user.Role;
import com.onsongalt.user.UserService;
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
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import java.security.Principal;
import java.util.List;

@RestController
class UserController {

    private final UserService userService;

    UserController(UserService userService) {
        this.userService = userService;
    }

    record UserResponse(long id, String username, String displayName, Role role, ChordOptions.Instrument instrument) {
        static UserResponse of(AppUser u) {
            return new UserResponse(u.getId(), u.getUsername(), u.getDisplayName(), u.getRole(), u.getInstrument());
        }
    }

    record CreateUserRequest(
            @NotBlank @Size(max = 50) @Pattern(regexp = "[A-Za-z0-9._-]+") String username,
            @Size(max = 100) String displayName,
            @NotBlank @Size(min = 8, max = 128) String password,
            @NotNull Role role) {
    }

    record UpdateUserRequest(@Size(max = 100) String displayName, Role role) {
    }

    record ResetPasswordRequest(@NotBlank @Size(min = 8, max = 128) String password) {
    }

    record InstrumentRequest(@NotNull ChordOptions.Instrument instrument) {
    }

    record ChangePasswordRequest(@NotBlank String currentPassword,
                                 @NotBlank @Size(min = 8, max = 128) String newPassword) {
    }

    @GetMapping("/api/me")
    UserResponse me(Principal principal) {
        return UserResponse.of(userService.byUsername(principal.getName()));
    }

    @PutMapping("/api/me/instrument")
    UserResponse changeInstrument(@Valid @RequestBody InstrumentRequest request, Principal principal) {
        return UserResponse.of(userService.changeInstrument(principal.getName(), request.instrument()));
    }

    @PutMapping("/api/me/password")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void changePassword(@Valid @RequestBody ChangePasswordRequest request, Principal principal) {
        userService.changePassword(principal.getName(), request.currentPassword(), request.newPassword());
    }

    @GetMapping("/api/users")
    List<UserResponse> list() {
        return userService.list().stream()
                .sorted(java.util.Comparator.comparing(AppUser::getRole).thenComparing(AppUser::getUsername))
                .map(UserResponse::of).toList();
    }

    @PostMapping("/api/users")
    @ResponseStatus(HttpStatus.CREATED)
    UserResponse create(@Valid @RequestBody CreateUserRequest request) {
        return UserResponse.of(userService.create(
                request.username(), request.displayName(), request.password(), request.role()));
    }

    @PutMapping("/api/users/{id}")
    UserResponse update(@PathVariable long id, @Valid @RequestBody UpdateUserRequest request, Principal principal) {
        return UserResponse.of(userService.update(id, request.displayName(), request.role(), principal.getName()));
    }

    @PutMapping("/api/users/{id}/password")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void resetPassword(@PathVariable long id, @Valid @RequestBody ResetPasswordRequest request) {
        userService.resetPassword(id, request.password());
    }

    @DeleteMapping("/api/users/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void delete(@PathVariable long id, Principal principal) {
        userService.delete(id, principal.getName());
    }
}
