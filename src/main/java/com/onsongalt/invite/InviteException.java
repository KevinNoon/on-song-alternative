package com.onsongalt.invite;

/** The invite link is unknown, expired or already used. Deliberately does not say which. */
public class InviteException extends RuntimeException {
    public InviteException() {
        super("This invite link is invalid or has expired. Ask your band leader for a new one.");
    }
}
