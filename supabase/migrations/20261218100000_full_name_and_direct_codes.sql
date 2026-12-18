-- Guests and hosts now give the lead guest's full name, not just the last name,
-- and direct bookings get a code made for them (they have no Airbnb code).

alter table public.bookings rename column lead_last_name to lead_name;

-- A code for a direct booking: WC + 8 characters, leaving out 0/O and 1/I/L so it reads back cleanly.
create function private.new_direct_code() returns text
language plpgsql set search_path = '' as $$
declare
  v_chars constant text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  v_code text;
begin
  loop
    v_code := 'WC';
    for i in 1..8 loop
      v_code := v_code || substr(v_chars, 1 + floor(random() * length(v_chars))::int, 1);
    end loop;
    exit when not exists (select 1 from public.bookings where confirmation_code = v_code);
  end loop;
  return v_code;
end $$;

-- A direct booking added without a code gets one.
create function private.fill_direct_code() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.confirmation_code is null and new.source = 'direct' then
    new.confirmation_code := private.new_direct_code();
  end if;
  return new;
end $$;

create trigger fill_direct_code before insert on public.bookings
  for each row execute function private.fill_direct_code();

-- Same functions as before, with p_name (the full name) in place of p_last_name.
drop function public.import_booking(text, text, text, date, date, int, int);
drop function public.save_booking(uuid, text, date, date, int, text, text);

create function public.save_booking(
  p_id uuid, p_name text, p_check_in date, p_check_out date, p_adults int, p_source text, p_phone text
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
  update public.bookings set lead_name = regexp_replace(btrim(p_name), '\s+', ' ', 'g'), check_in = p_check_in,
    check_out = p_check_out, adults = p_adults, source = p_source, contact_phone = p_phone, status = v_status
  where id = p_id;
  return v_status;
end $$;
revoke all on function public.save_booking(uuid, text, date, date, int, text, text) from public, anon;
grant execute on function public.save_booking(uuid, text, date, date, int, text, text) to authenticated, service_role;

-- Returns added | confirmed | updated | cancelled | unchanged | not_found.
create function public.import_booking(
  p_kind text, p_code text, p_name text, p_check_in date, p_check_out date, p_adults int, p_children int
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
    if p_name is null or p_check_in is null or p_check_out is null or p_adults is null then return 'not_found'; end if;
    insert into public.bookings (confirmation_code, source, lead_name, check_in, check_out, adults, children)
    values (p_code, 'airbnb', regexp_replace(btrim(p_name), '\s+', ' ', 'g'), p_check_in, p_check_out, p_adults, p_children);
    return 'added';
  end if;
  -- The same confirmation again must not undo a host's corrections.
  if b.status = 'cancelled' or (p_kind = 'confirmed' and b.status <> 'unmatched') then return 'unchanged'; end if;
  perform public.save_booking(b.id, coalesce(p_name, b.lead_name), coalesce(p_check_in, b.check_in),
    coalesce(p_check_out, b.check_out), coalesce(p_adults, b.adults), 'airbnb', b.contact_phone);
  update public.bookings set children = coalesce(p_children, children) where id = b.id;
  return case when b.status = 'unmatched' then 'confirmed' else 'updated' end;
end $$;
revoke all on function public.import_booking(text, text, text, date, date, int, int) from public, anon, authenticated;
grant execute on function public.import_booking(text, text, text, date, date, int, int) to service_role;
