package com.onsongalt.web;

import com.onsongalt.annotation.AnnotationService;
import com.onsongalt.annotation.SongAnnotation;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.security.Principal;
import java.time.Instant;

/** Every signed-in user keeps their own pen marks, highlights and text over each song. */
@RestController
@RequestMapping("/api/songs/{songId}/annotations")
class AnnotationController {

    private final AnnotationService service;

    AnnotationController(AnnotationService service) {
        this.service = service;
    }

    record AnnotationRequest(@NotBlank @Size(max = AnnotationService.MAX_LENGTH) String data) {
    }

    record AnnotationResponse(String data, Instant updatedAt) {
        static final AnnotationResponse NONE = new AnnotationResponse(null, null);

        static AnnotationResponse of(SongAnnotation a) {
            return new AnnotationResponse(a.getData(), a.getUpdatedAt());
        }
    }

    @GetMapping
    AnnotationResponse get(@PathVariable long songId, Principal principal) {
        return service.get(principal.getName(), songId).map(AnnotationResponse::of).orElse(AnnotationResponse.NONE);
    }

    @PutMapping
    AnnotationResponse save(@PathVariable long songId, @Valid @RequestBody AnnotationRequest request, Principal principal) {
        return AnnotationResponse.of(service.save(principal.getName(), songId, request.data()));
    }

    @DeleteMapping
    ResponseEntity<Void> delete(@PathVariable long songId, Principal principal) {
        service.delete(principal.getName(), songId);
        return ResponseEntity.noContent().build();
    }
}
