-- Bookings read from Airbnb's emails by the script in /gmail.
alter table public.bookings add column children int check (children between 0 and 30);
alter table public.bookings drop constraint bookings_status_check;
alter table public.bookings add constraint bookings_status_check
  check (status in ('link_sent', 'in_progress', 'checked_in', 'unmatched', 'visa_check', 'cancelled'));

-- Emails the script couldn't read, shown to the host until dismissed.
create table public.import_problems (
  id           uuid primary key default gen_random_uuid(),
  message_id   text not null unique,
  subject      text not null,
  reason       text not null,
  received_at  timestamptz not null,
  dismissed_at timestamptz,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
alter table public.import_problems enable row level security;
revoke all on public.import_problems from anon, authenticated;
grant all on public.import_problems to service_role;
grant select, update (dismissed_at) on public.import_problems to authenticated;
create policy "hosts read import problems" on public.import_problems
  for select to authenticated using ((select private.is_host()));
create policy "hosts dismiss import problems" on public.import_problems
  for update to authenticated using ((select private.is_host())) with check ((select private.is_host()));
create trigger touch_updated_at before update on public.import_problems
  for each row execute function private.touch_updated_at();

grant execute on function public.save_booking(uuid, text, date, date, int, text, text) to service_role;

-- Returns added | confirmed | updated | cancelled | unchanged | not_found.
create function public.import_booking(
  p_kind text, p_code text, p_last_name text, p_check_in date, p_check_out date, p_adults int, p_children int
) returns text
language plpgsql set search_path = '' as $$
declare b public.bookings;
begin
  select * into b from public.bookings where confirmation_code = p_code for update;
  if p_kind = 'cancelled' then
    if not found then return 'not_found'; end if;
    if b.status = 'cancelled' then return 'unchanged'; end if;
    update public.bookings set status = 'cancelled' where id = b.id;
    return 'cancelled';
  end if;
  if not found then
    if p_last_name is null or p_check_in is null or p_check_out is null or p_adults is null then return 'not_found'; end if;
    insert into public.bookings (confirmation_code, source, lead_last_name, check_in, check_out, adults, children)
    values (p_code, 'airbnb', p_last_name, p_check_in, p_check_out, p_adults, p_children);
    return 'added';
  end if;
  -- The same confirmation again must not undo a host's corrections.
  if b.status = 'cancelled' or (p_kind = 'confirmed' and b.status <> 'unmatched') then return 'unchanged'; end if;
  perform public.save_booking(b.id, coalesce(p_last_name, b.lead_last_name), coalesce(p_check_in, b.check_in),
    coalesce(p_check_out, b.check_out), coalesce(p_adults, b.adults), 'airbnb', b.contact_phone);
  update public.bookings set children = coalesce(p_children, children) where id = b.id;
  return case when b.status = 'unmatched' then 'confirmed' else 'updated' end;
end $$;
revoke all on function public.import_booking(text, text, text, date, date, int, int) from public, anon, authenticated;
grant execute on function public.import_booking(text, text, text, date, date, int, int) to service_role;

-- Email subjects can hold a guest's name, so they don't stay either.
create or replace function private.run_purge() returns bigint
language plpgsql set search_path = '' as $$
declare v_url text; v_secret text;
begin
  delete from public.import_problems where received_at < now() - interval '60 days';
  select decrypted_secret into v_url from vault.decrypted_secrets where name = 'project_url';
  select decrypted_secret into v_secret from vault.decrypted_secrets where name = 'cron_secret';
  if v_url is null or v_secret is null then raise exception 'run supabase/set_cron_secret.sh first'; end if;
  return net.http_post(
    url := v_url || '/functions/v1/purge-expired-ids', body := '{}'::jsonb,
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-secret', v_secret),
    timeout_milliseconds := 60000);
end $$;
