# On Song Alternative (chordbook)

Self-hosted chord chart and setlist web app for bands. Runs on your own server, so iPad and
Android devices just open it in the browser. No app store or sideloading needed.

## Status

Step 1 of 4 is done: backend, users and roles, song library, and SongSelect import.

## Run locally

```bash
./mvnw spring-boot:run
```

On first start a leader account `admin` is created. Its password is printed in the log, or you can set it
with `CHORDBOOK_ADMIN_PASSWORD`. The default database is a local H2 file in `./data`. For Postgres,
run with `SPRING_PROFILES_ACTIVE=postgres` and set `DATABASE_URL`, `DATABASE_USER` and `DATABASE_PASSWORD`.

## Importing from SongSelect

CCLI keeps the SongSelect API for approved partners only. Instead, download each song's
**ChordPro** file (or its lyrics `.txt`) from SongSelect, then upload one or many files at once:

```bash
curl -u admin:PASSWORD -F files=@song1.chordpro -F files=@song2.chordpro \
     -H "X-XSRF-TOKEN: ..." http://localhost:8080/api/songs/import
```

The app picks up the title, artist, key, tempo, time signature, CCLI number and copyright, and leaves the
footer out of the chart. Each file gets its own result: `CREATED`, `DUPLICATE` (same CCLI number, or
same title and artist) or `FAILED`.

## API

| Method | Path | Who |
|---|---|---|
| GET | `/api/songs?q=&page=&size=` | everyone |
| GET | `/api/songs/{id}` (includes the parsed chart) | everyone |
| POST / PUT / DELETE | `/api/songs[/{id}]` with body `{"source": "<ChordPro>"}` | leader |
| POST | `/api/songs/import` (multipart `files`) | leader |
| GET | `/api/me`, PUT `/api/me/password` | everyone |
| GET / POST / DELETE | `/api/users[/{id}]` | leader |

Errors come back as RFC 9457 problem details.

## Tests

```bash
./mvnw test
```

Requires Java 21. Built with Spring Boot 4.2, JUnit 5 and Mockito.
