package com.onsongalt.importer;

/** Outcome for one uploaded file. {@code songId} is the new song, or the existing one for duplicates. */
public record ImportResult(String fileName, Status status, Long songId, String title, String message) {

    public enum Status { CREATED, DUPLICATE, FAILED }

    static ImportResult created(String fileName, long songId, String title) {
        return new ImportResult(fileName, Status.CREATED, songId, title, null);
    }

    static ImportResult duplicate(String fileName, long existingId, String message) {
        return new ImportResult(fileName, Status.DUPLICATE, existingId, null, message);
    }

    static ImportResult failed(String fileName, String message) {
        return new ImportResult(fileName, Status.FAILED, null, null, message);
    }
}
