package com.onsongalt.setlist;

public class SetlistNotFoundException extends RuntimeException {
    public SetlistNotFoundException(long id) {
        super("Setlist " + id + " not found");
    }
}
