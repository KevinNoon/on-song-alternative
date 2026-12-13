package com.onsongalt.setlist;

import com.onsongalt.setlist.Setlist.ItemSpec;
import com.onsongalt.song.InvalidSongException;
import com.onsongalt.song.SongRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDate;
import java.util.HashSet;
import java.util.List;
import java.util.Set;

@Service
@Transactional(readOnly = true)
public class SetlistService {

    static final int MAX_ITEMS = 100;

    private final SetlistRepository repository;
    private final SongRepository songRepository;

    public SetlistService(SetlistRepository repository, SongRepository songRepository) {
        this.repository = repository;
        this.songRepository = songRepository;
    }

    public List<Setlist> list() {
        return repository.findAllForListing();
    }

    public Setlist get(long id) {
        return repository.findById(id).orElseThrow(() -> new SetlistNotFoundException(id));
    }

    @Transactional
    public Setlist create(String name, LocalDate date, String notes, List<ItemSpec> items, String username) {
        validate(items);
        Setlist setlist = new Setlist(name, date, notes, username);
        setlist.replaceItems(items);
        return repository.save(setlist);
    }

    @Transactional
    public Setlist update(long id, String name, LocalDate date, String notes, List<ItemSpec> items) {
        validate(items);
        Setlist setlist = get(id);
        setlist.describe(name, date, notes);
        setlist.replaceItems(items);
        return setlist;
    }

    @Transactional
    public void delete(long id) {
        repository.delete(get(id));
    }

    private void validate(List<ItemSpec> items) {
        if (items.size() > MAX_ITEMS) {
            throw new InvalidSongException("A setlist can hold at most " + MAX_ITEMS + " songs");
        }
        Set<Long> ids = new HashSet<>();
        items.forEach(i -> ids.add(i.songId()));
        long found = songRepository.countByIdIn(ids);
        if (found != ids.size()) {
            throw new InvalidSongException("Setlist refers to a song that no longer exists");
        }
    }
}
