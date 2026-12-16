-- Database helpers for the Edge Functions. Callable by the server key only.

create table public.rate_limits (
  key          text primary key,          -- hashed, so no IP addresses are stored
  window_start timestamptz not null default now(),
  hits         int not null default 1,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
alter table public.rate_limits enable row level security;
revoke all on public.rate_limits from anon, authenticated;
grant all on public.rate_limits to service_role;

-- Counts one hit; true while the caller is within the limit.
create function public.hit_rate_limit(p_key text, p_max int, p_window_seconds int) returns boolean
language sql set search_path = '' as $$
  insert into public.rate_limits as r (key) values (p_key)
  on conflict (key) do update set
    hits         = case when r.window_start < now() - make_interval(secs => p_window_seconds) then 1 else r.hits + 1 end,
    window_start = case when r.window_start < now() - make_interval(secs => p_window_seconds) then now() else r.window_start end,
    updated_at   = now()
  returning hits <= p_max
$$;

-- One check-in per booking.
drop index public.consents_booking_id_idx;
alter table public.consents add constraint consents_booking_id_key unique (booking_id);

-- A guest can be dropped from a booking; the log entry of who viewed their ID stays.
alter table public.access_log alter column id_document_id drop not null;
alter table public.access_log drop constraint access_log_id_document_id_fkey;
alter table public.access_log add constraint access_log_id_document_id_fkey
  foreign key (id_document_id) references public.id_documents (id) on delete set null;

-- Records consent, opens a visa check if needed and moves the status, all or nothing.
-- Unmatched bookings stay unmatched until the host confirms them.
create function public.submit_checkin(
  p_booking_id uuid, p_signed_name text, p_ip inet, p_user_agent text, p_version text
) returns text
language plpgsql set search_path = '' as $$
declare v_status text; v_foreign boolean;
begin
  select status into v_status from public.bookings where id = p_booking_id for update;
  if not found then raise exception 'booking not found'; end if;

  insert into public.consents (booking_id, rules_accepted, data_consent, signed_name, ip, user_agent, consent_text_version)
  values (p_booking_id, true, true, p_signed_name, p_ip, p_user_agent, p_version);

  select exists (select 1 from public.guests where booking_id = p_booking_id and nationality = 'foreign') into v_foreign;
  if v_foreign then
    insert into public.visa_checks (booking_id) values (p_booking_id) on conflict (booking_id) do nothing;
  end if;

  if v_status <> 'unmatched' then
    v_status := case when v_foreign then 'visa_check' else 'checked_in' end;
    update public.bookings set status = v_status where id = p_booking_id;
  end if;
  return v_status;
end $$;

-- Six months after check-out, drop contact details and technical traces.
-- Names, nationality, stay dates and the signed consent stay as the guest register.
create function public.scrub_expired_personal_data(p_today date) returns int
language plpgsql set search_path = '' as $$
declare n int;
begin
  update public.guests g set phone = null, email = null, home_address = null
  from public.bookings b
  where b.id = g.booking_id and (b.check_out + interval '6 months')::date < p_today
    and (g.phone is not null or g.email is not null or g.home_address is not null);
  get diagnostics n = row_count;

  update public.consents c set ip = null, user_agent = null
  from public.bookings b
  where b.id = c.booking_id and (b.check_out + interval '6 months')::date < p_today
    and (c.ip is not null or c.user_agent is not null);

  delete from public.rate_limits where updated_at < now() - interval '1 day';
  return n;
end $$;

revoke all on function public.hit_rate_limit(text, int, int) from public, anon, authenticated;
revoke all on function public.submit_checkin(uuid, text, inet, text, text) from public, anon, authenticated;
revoke all on function public.scrub_expired_personal_data(date) from public, anon, authenticated;
grant execute on function public.hit_rate_limit(text, int, int) to service_role;
grant execute on function public.submit_checkin(uuid, text, inet, text, text) to service_role;
grant execute on function public.scrub_expired_personal_data(date) to service_role;
