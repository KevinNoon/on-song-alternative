package com.onsongalt.song;

public class SongNotFoundException extends RuntimeException {
    public SongNotFoundException(long id) {
        super("Song " + id + " not found");
    }
}
