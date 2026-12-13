package com.onsongalt.setlist;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.FetchType;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.Table;

/**
 * One song in a setlist. {@code transpose} is the band key for this performance (set by the leader);
 * each member's own transpose and capo are applied on top of it.
 */
@Entity
@Table(name = "setlist_item")
public class SetlistItem {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "setlist_id", nullable = false)
    private Setlist setlist;

    @Column(name = "song_id", nullable = false)
    private long songId;

    @Column(nullable = false)
    private int position;

    @Column(nullable = false)
    private int transpose;

    private String notes;

    protected SetlistItem() {
        // for JPA
    }

    SetlistItem(Setlist setlist, long songId, int position, int transpose, String notes) {
        this.setlist = setlist;
        this.songId = songId;
        this.position = position;
        this.transpose = transpose;
        this.notes = notes == null || notes.isBlank() ? null : notes.strip();
    }

    public long getSongId() { return songId; }
    public int getPosition() { return position; }
    public int getTranspose() { return transpose; }
    public String getNotes() { return notes; }
}
