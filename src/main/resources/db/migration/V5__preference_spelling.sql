-- Sharp/flat choice for enharmonic keys (C# vs Db). Null = automatic.
alter table song_preference add column spelling varchar(6);
