package com.onsongalt.web;

import com.onsongalt.score.InvalidScoreException;
import com.onsongalt.score.ScoreNotFoundException;
import com.onsongalt.song.DuplicateSongException;
import com.onsongalt.song.InvalidSongException;
import com.onsongalt.song.SongNotFoundException;
import com.onsongalt.user.UserException;
import org.springframework.http.HttpStatus;
import org.springframework.http.ProblemDetail;
import org.springframework.orm.ObjectOptimisticLockingFailureException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.servlet.mvc.method.annotation.ResponseEntityExceptionHandler;

/** Maps domain exceptions to RFC 9457 problem responses. */
@RestControllerAdvice
class ApiExceptionHandler extends ResponseEntityExceptionHandler {

    @ExceptionHandler(SongNotFoundException.class)
    ProblemDetail notFound(SongNotFoundException e) {
        return ProblemDetail.forStatusAndDetail(HttpStatus.NOT_FOUND, e.getMessage());
    }

    @ExceptionHandler(com.onsongalt.setlist.SetlistNotFoundException.class)
    ProblemDetail setlistNotFound(com.onsongalt.setlist.SetlistNotFoundException e) {
        return ProblemDetail.forStatusAndDetail(HttpStatus.NOT_FOUND, e.getMessage());
    }

    @ExceptionHandler(com.onsongalt.invite.InviteException.class)
    ProblemDetail invite(com.onsongalt.invite.InviteException e) {
        return ProblemDetail.forStatusAndDetail(HttpStatus.GONE, e.getMessage());
    }

    @ExceptionHandler(DuplicateSongException.class)
    ProblemDetail duplicate(DuplicateSongException e) {
        ProblemDetail pd = ProblemDetail.forStatusAndDetail(HttpStatus.CONFLICT, e.getMessage());
        pd.setProperty("existingId", e.existingId());
        return pd;
    }

    @ExceptionHandler(InvalidSongException.class)
    ProblemDetail invalid(InvalidSongException e) {
        return ProblemDetail.forStatusAndDetail(HttpStatus.UNPROCESSABLE_CONTENT, e.getMessage());
    }

    @ExceptionHandler(ScoreNotFoundException.class)
    ProblemDetail scoreNotFound(ScoreNotFoundException e) {
        return ProblemDetail.forStatusAndDetail(HttpStatus.NOT_FOUND, e.getMessage());
    }

    @ExceptionHandler(InvalidScoreException.class)
    ProblemDetail invalidScore(InvalidScoreException e) {
        return ProblemDetail.forStatusAndDetail(HttpStatus.UNPROCESSABLE_CONTENT, e.getMessage());
    }

    @ExceptionHandler(UserException.class)
    ProblemDetail user(UserException e) {
        return ProblemDetail.forStatusAndDetail(HttpStatus.CONFLICT, e.getMessage());
    }

    @ExceptionHandler(ObjectOptimisticLockingFailureException.class)
    ProblemDetail concurrentEdit() {
        return ProblemDetail.forStatusAndDetail(HttpStatus.CONFLICT,
                "Someone else changed this song. Reload and try again.");
    }
}
