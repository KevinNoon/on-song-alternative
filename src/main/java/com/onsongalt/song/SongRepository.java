package com.onsongalt.song;

import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.Optional;

public interface SongRepository extends JpaRepository<Song, Long> {

    long countByIdIn(java.util.Collection<Long> ids);

    java.util.List<Song> findByIdIn(java.util.Collection<Long> ids);

    Optional<Song> findByCcliNumber(String ccliNumber);

    Optional<Song> findFirstBySearchTitle(String searchTitle);

    @Query("""
            select s from Song s
            where :q = ''
               or s.searchTitle like concat('%', :q, '%')
               or lower(s.artist) like concat('%', :q, '%')
               or s.ccliNumber = :q
            """)
    Page<Song> search(@Param("q") String normalizedQuery, Pageable pageable);
}
