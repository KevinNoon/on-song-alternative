package com.onsongalt.song;

import com.onsongalt.chordpro.ChordProParser;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.data.jpa.test.autoconfigure.DataJpaTest;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Sort;

import static org.assertj.core.api.Assertions.assertThat;

/** Runs against the real Flyway schema on an in-memory database. */
@DataJpaTest
class SongRepositoryTest {

    @Autowired
    private SongRepository repository;

    private final ChordProParser parser = new ChordProParser();

    @BeforeEach
    void seed() {
        save("{title: Amazing Grace}\n{artist: John Newton}\n{ccli: 1234567}");
        save("{title: How Great Thou Art}\n{artist: Carl Boberg}");
        save("{title: Great Is Thy Faithfulness}\n{artist: Thomas Chisholm}");
    }

    @Test
    void searchMatchesTitleIgnoringCaseAndPunctuation() {
        assertThat(search("GREAT!")).containsExactly("Great Is Thy Faithfulness", "How Great Thou Art");
    }

    @Test
    void searchMatchesArtistAndCcliNumber() {
        assertThat(search("boberg")).containsExactly("How Great Thou Art");
        assertThat(search("1234567")).containsExactly("Amazing Grace");
    }

    @Test
    void emptyQueryReturnsEverything() {
        assertThat(search("")).hasSize(3);
    }

    private java.util.List<String> search(String q) {
        return repository.search(Song.normalize(q), PageRequest.of(0, 10, Sort.by("searchTitle")))
                .map(Song::getTitle).getContent();
    }

    private void save(String source) {
        repository.save(new Song(source, parser.parse(source).metadata(), "test"));
    }
}
