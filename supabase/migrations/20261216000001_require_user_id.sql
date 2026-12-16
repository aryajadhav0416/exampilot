-- Delete existing unowned test rows (chunks first to respect foreign key)
delete from chunks;
delete from documents;

-- Require every document and chunk to belong to a user
alter table documents alter column user_id set not null;
alter table chunks alter column user_id set not null;

-- Confirm match_chunks runs with the caller's permissions (security invoker)
alter function match_chunks(vector(768), int) security invoker;

