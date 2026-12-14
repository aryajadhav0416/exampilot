-- Enable the pgvector extension for storing and querying vector embeddings
create extension if not exists vector;

-- Store uploaded study note documents, each tied to a user
create table documents (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users default auth.uid(),
  title text,
  created_at timestamptz default now()
);

-- Store text chunks and their vector embeddings for each document
create table chunks (
  id bigint generated always as identity primary key,
  document_id uuid references documents on delete cascade,
  user_id uuid references auth.users default auth.uid(),
  content text,
  chunk_index int,
  embedding vector(768)
);

