package com.onsongalt.score;

public class ScoreNotFoundException extends RuntimeException {
    public ScoreNotFoundException(long id) {
        super("Score " + id + " not found");
    }
}
