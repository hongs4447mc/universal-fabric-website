-- Universal Fabric Remote Console
-- The tables are created in the UF Supabase project. The Edge Function accesses
-- them using the service role after validating either a signed UF server token
-- or an authenticated, allowlisted owner account. Do not add anon/authenticated
-- write policies to these tables.

create table if not exists public.uf_rc_servers (
  server_id uuid primary key,
  license_id text not null,
  token_hash text not null,
  mc text,
  uf text,
  revoked boolean not null default false,
  online boolean not null default false,
  last_seen timestamptz not null default now()
);

create table if not exists public.uf_rc_lines (
  id bigint generated always as identity primary key,
  server_id uuid not null references public.uf_rc_servers on delete cascade,
  text text not null,
  at timestamptz not null default now()
);

create table if not exists public.uf_rc_commands (
  id uuid primary key default gen_random_uuid(),
  server_id uuid not null references public.uf_rc_servers on delete cascade,
  command text not null check (char_length(command) between 1 and 256),
  sent_by text not null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  done boolean not null default false
);

create index if not exists uf_rc_servers_license_id_idx
  on public.uf_rc_servers (license_id);

create index if not exists uf_rc_lines_server_id_id_idx
  on public.uf_rc_lines (server_id, id desc);

create index if not exists uf_rc_commands_pending_idx
  on public.uf_rc_commands (server_id, done, expires_at);

alter table public.uf_rc_servers enable row level security;
alter table public.uf_rc_lines enable row level security;
alter table public.uf_rc_commands enable row level security;
