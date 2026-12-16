-- What the host dashboard needs. The public functions run with the caller's own
-- rights, so the row-level rules still apply to them.

-- The number the host has before the guest fills anything in.
alter table public.bookings add column contact_phone text;

-- Edits a booking. For an unmatched one this is also "Confirm": the status
-- moves to wherever the guest has got to.
create function public.save_booking(
  p_id uuid, p_last_name text, p_check_in date, p_check_out date, p_adults int, p_source text, p_phone text
) returns text
language plpgsql set search_path = '' as $$
declare v_status text;
begin
  select status into v_status from public.bookings where id = p_id for update;
  if not found then raise exception 'booking not found' using errcode = 'P0002'; end if;
  if v_status = 'unmatched' then
    v_status := case
      when exists (select 1 from public.consents where booking_id = p_id) then
        case when exists (select 1 from public.visa_checks where booking_id = p_id and checked_at is null)
          then 'visa_check' else 'checked_in' end
      when exists (select 1 from public.guests where booking_id = p_id) then 'in_progress'
      else 'link_sent' end;
  end if;
  update public.bookings set lead_last_name = btrim(p_last_name), check_in = p_check_in, check_out = p_check_out,
    adults = p_adults, source = p_source, contact_phone = p_phone, status = v_status
  where id = p_id;
  return v_status;
end $$;

create function public.mark_visas_checked(p_booking_id uuid) returns void
language plpgsql set search_path = '' as $$
begin
  update public.visa_checks set checked_at = now(), checked_by = auth.uid()
  where booking_id = p_booking_id and checked_at is null;
  update public.bookings set status = 'checked_in' where id = p_booking_id and status = 'visa_check';
end $$;

-- Unlocks a finished check-in so the guest can redo it, e.g. after a blurry photo.
-- Hosts can't delete consents themselves, hence the privileged helper.
create function private.reopen_checkin(p_booking_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_host() then raise exception 'not a host' using errcode = '42501'; end if;
  delete from public.consents where booking_id = p_booking_id;
  delete from public.visa_checks where booking_id = p_booking_id;
  update public.bookings set status = 'in_progress' where id = p_booking_id and status in ('checked_in', 'visa_check');
end $$;
create function public.reopen_checkin(p_booking_id uuid) returns void
language sql set search_path = '' as $$ select private.reopen_checkin(p_booking_id) $$;

revoke all on function private.reopen_checkin(uuid) from public;
grant execute on function private.reopen_checkin(uuid) to authenticated;
revoke all on function public.save_booking(uuid, text, date, date, int, text, text) from public, anon;
revoke all on function public.mark_visas_checked(uuid) from public, anon;
revoke all on function public.reopen_checkin(uuid) from public, anon;
grant execute on function public.save_booking(uuid, text, date, date, int, text, text) to authenticated;
grant execute on function public.mark_visas_checked(uuid) to authenticated;
grant execute on function public.reopen_checkin(uuid) to authenticated;
