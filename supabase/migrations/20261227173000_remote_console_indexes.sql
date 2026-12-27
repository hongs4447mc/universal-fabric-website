-- Remote Console lookup and per-license single-server guard.
create unique index if not exists uf_rc_servers_one_unrevoked_per_license
  on public.uf_rc_servers (license_id)
  where revoked = false;

create index if not exists uf_rc_lines_server_id_id_desc
  on public.uf_rc_lines (server_id, id desc);

create index if not exists uf_rc_commands_server_pending_expiry
  on public.uf_rc_commands (server_id, done, expires_at);
