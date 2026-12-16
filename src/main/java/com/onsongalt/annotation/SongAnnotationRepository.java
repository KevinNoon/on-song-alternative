package com.onsongalt.annotation;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.Optional;

public interface SongAnnotationRepository extends JpaRepository<SongAnnotation, Long> {

    Optional<SongAnnotation> findByUserIdAndSongId(long userId, long songId);

    void deleteByUserIdAndSongId(long userId, long songId);
}
