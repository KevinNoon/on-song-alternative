-- The transposing instrument each player reads for (B_FLAT, E_FLAT, F, G). Null = concert pitch.
alter table app_user add column instrument varchar(8);
