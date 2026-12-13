package com.onsongalt.setlist;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;

import java.util.List;

public interface SetlistRepository extends JpaRepository<Setlist, Long> {

    /** Upcoming and undated first, then past events, newest first. */
    @Query("select s from Setlist s order by case when s.eventDate is null then 0 else 1 end, s.eventDate desc, s.updatedAt desc")
    List<Setlist> findAllForListing();
}
