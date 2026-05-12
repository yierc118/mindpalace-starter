-- Enable pgvector extension
create extension if not exists vector;

-- Documents table: one row per vault markdown file
create table documents (
  id uuid primary key default gen_random_uuid(),
  vault_path text unique not null,
  title text not null,
  content text not null,
  embedding vector(768),
  domain text,
  category text,
  cloud_provider text[],
  tags text[],
  source_url text,
  source_type text,
  ingested_at timestamptz default now(),
  updated_at timestamptz default now()
);

-- Vector similarity search index
create index on documents
  using ivfflat (embedding vector_cosine_ops)
  with (lists = 100);

-- Job runs tracking table
create table job_runs (
  id uuid primary key default gen_random_uuid(),
  job_name text not null,
  started_at timestamptz not null,
  completed_at timestamptz,
  status text not null check (status in ('running', 'success', 'error')),
  items_processed integer default 0,
  errors text,
  created_at timestamptz default now()
);

-- Vector similarity search — called by MCP search_knowledge tool
create or replace function match_documents(
  query_embedding vector(768),
  match_count     int     default 5,
  filter_domain   text    default null
)
returns table (
  vault_path  text,
  title       text,
  content     text,
  tags        text[],
  source_url  text,
  domain      text,
  similarity  float
)
language sql stable
as $$
  select
    vault_path,
    title,
    content,
    tags,
    source_url,
    domain,
    1 - (embedding <=> query_embedding) as similarity
  from documents
  where (filter_domain is null or domain = filter_domain)
    and embedding is not null
  order by embedding <=> query_embedding
  limit match_count;
$$;
