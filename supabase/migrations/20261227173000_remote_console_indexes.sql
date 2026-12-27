-- Remote Console lookup and per-license single-server guard.
create unique index if not exists uf_rc_servers_one_unrevoked_per_license
  on public.uf_rc_servers (license_id)
  where revoked = false;

create index if not exists uf_rc_lines_server_id_id_desc
  on public.uf_rc_lines (server_id, id desc);

create index if not exists uf_rc_commands_server_pending_expiry
  on public.uf_rc_commands (server_id, done, expires_at);

-- Revoke Remote Console in the same transaction whenever an owner revokes or expires a license.
create or replace function public.uf_revoke_remote_console_on_license_inactive()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.status <> 'active'
     or (new.expires_at is not null and new.expires_at <= now()) then
    update public.uf_rc_servers
       set revoked = true, online = false
     where license_id = new.id::text
       and revoked = false;
  end if;
  return new;
end;
$$;

drop trigger if exists uf_revoke_remote_console_on_license_inactive on public.uf_licenses;
create trigger uf_revoke_remote_console_on_license_inactive
after update of status, expires_at on public.uf_licenses
for each row execute function public.uf_revoke_remote_console_on_license_inactive();

revoke all on function public.uf_revoke_remote_console_on_license_inactive() from public, anon, authenticated;
grant execute on function public.uf_revoke_remote_console_on_license_inactive() to service_role;
