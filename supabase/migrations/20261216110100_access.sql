-- Who can touch what. Guests (anon) get nothing: they only go through Edge Functions.

create function private.is_host() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.hosts where id = (select auth.uid()))
$$;
revoke all on all functions in schema private from public;
grant usage on schema private to authenticated;
grant execute on function private.is_host() to authenticated;

-- Start from zero, for these tables and any added later.
revoke all on all tables    in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;
alter default privileges in schema public revoke all on tables    from anon, authenticated;
alter default privileges in schema public revoke all on sequences from anon, authenticated;
alter default privileges in schema public revoke execute on functions from public, anon, authenticated;

grant all on all tables in schema public to service_role;
alter default privileges in schema public grant all on tables to service_role;

grant select                 on public.hosts        to authenticated;
grant select, insert, update on public.bookings     to authenticated;
grant select, insert, update on public.guests       to authenticated;
grant select, insert, update on public.consents     to authenticated;
grant select, insert, update on public.visa_checks  to authenticated;
grant select                 on public.id_documents to authenticated;
-- access_log: no grant. Only the server writes or reads it.

alter table public.hosts        enable row level security;
alter table public.bookings     enable row level security;
alter table public.guests       enable row level security;
alter table public.id_documents enable row level security;
alter table public.consents     enable row level security;
alter table public.visa_checks  enable row level security;
alter table public.access_log   enable row level security;

create policy "hosts read hosts" on public.hosts
  for select to authenticated using ((select private.is_host()));
create policy "hosts read id documents" on public.id_documents
  for select to authenticated using ((select private.is_host()));

do $$
declare t text;
begin
  foreach t in array array['bookings','guests','consents','visa_checks'] loop
    execute format('create policy "hosts read %1$s" on public.%1$I for select to authenticated
                    using ((select private.is_host()))', t);
    execute format('create policy "hosts add %1$s" on public.%1$I for insert to authenticated
                    with check ((select private.is_host()))', t);
    execute format('create policy "hosts update %1$s" on public.%1$I for update to authenticated
                    using ((select private.is_host())) with check ((select private.is_host()))', t);
  end loop;
end $$;
