-- Define a SQL function to find the closest matching chunks for a query embedding
create or replace function match_chunks(
  -- The 768-dimensional vector of the user's question
  query_embedding vector(768),
  -- Maximum number of matching chunks to return (defaults to 4)
  match_count int default 4
)
-- Define the columns returned by this function
returns table (
  id bigint,
  document_id uuid,
  content text,
  chunk_index int,
  similarity float
)
-- Use plain SQL and mark stable because it only reads data
language sql stable
-- Run with the caller's permissions (needed so RLS applies later)
security invoker
as $$
  -- Select chunk fields and compute cosine similarity (1 - cosine distance)
  select
    id,
    document_id,
    content,
    chunk_index,
    1 - (embedding <=> query_embedding) as similarity
  -- Read from the chunks table
  from chunks
  -- Sort by cosine distance ascending so closest matches come first
  order by embedding <=> query_embedding asc
  -- Return only the top match_count rows
  limit match_count;
$$;

