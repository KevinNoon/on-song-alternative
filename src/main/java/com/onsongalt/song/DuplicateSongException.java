package com.onsongalt.song;

public class DuplicateSongException extends RuntimeException {
    private final long existingId;

    public DuplicateSongException(String title, long existingId) {
        super("'" + title + "' is already in the library");
        this.existingId = existingId;
    }

    public long existingId() {
        return existingId;
    }
}
