package com.onsongalt.user;

/** A user-management request that conflicts with current state (duplicate name, last leader, etc.). */
public class UserException extends RuntimeException {
    public UserException(String message) {
        super(message);
    }
}
