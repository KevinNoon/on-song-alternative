-- Per-song chord display overrides; null = use the player's system setting.
alter table song_preference add column instrument varchar(8);
alter table song_preference add column chord_position varchar(8);
alter table song_preference add column chord_style varchar(8);
alter table song_preference add column split_chord varchar(12);
