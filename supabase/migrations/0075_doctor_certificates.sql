-- A doctor's registration and degree certificate uploads (file metadata; the files are in storage).
alter table doctors add column if not exists certificates jsonb;
