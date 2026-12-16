-- Six months after check-out everything about a stay is deleted, not just the IDs.
drop function public.scrub_expired_personal_data(date);

-- Runs after the files are gone. A booking with a file still in storage is left
-- for the next run, so a file can never lose the row that points to it.
create function public.delete_expired_bookings(p_today date) returns int
language plpgsql set search_path = '' as $$
declare v_ids uuid[];
begin
  select array_agg(b.id) into v_ids from public.bookings b
  where ((b.check_out + interval '6 months')::date < p_today
      -- Abandoned before any dates were given, so no ID was ever uploaded.
      or (b.status = 'unmatched' and b.check_out is null and b.created_at < now() - interval '30 days'))
    and not exists (select 1 from public.id_documents d join public.guests g on g.id = d.guest_id
                    where g.booking_id = b.id and d.deleted_at is null);
  delete from public.id_documents d using public.guests g where g.id = d.guest_id and g.booking_id = any (v_ids);
  delete from public.bookings where id = any (v_ids); -- guests, consents and visa checks go with it
  delete from public.rate_limits where updated_at < now() - interval '1 day';
  return coalesce(cardinality(v_ids), 0);
end $$;
revoke all on function public.delete_expired_bookings(date) from public, anon, authenticated;
grant execute on function public.delete_expired_bookings(date) to service_role;

-- The address and secret live in Vault; supabase/set_cron_secret.sh puts them there.
create function private.run_purge() returns bigint
language plpgsql set search_path = '' as $$
declare v_url text; v_secret text;
begin
  select decrypted_secret into v_url from vault.decrypted_secrets where name = 'project_url';
  select decrypted_secret into v_secret from vault.decrypted_secrets where name = 'cron_secret';
  if v_url is null or v_secret is null then raise exception 'run supabase/set_cron_secret.sh first'; end if;
  return net.http_post(
    url := v_url || '/functions/v1/purge-expired-ids', body := '{}'::jsonb,
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-secret', v_secret),
    timeout_milliseconds := 60000);
end $$;
revoke all on function private.run_purge() from public;

-- 20:30 UTC is 02:00 in India.
select cron.schedule('purge-expired-ids', '30 20 * * *', 'select private.run_purge()');
