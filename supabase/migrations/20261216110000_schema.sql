-- Worli Cottage check-in: tables, constraints and triggers.
-- Access rules live in the next migration.

create schema if not exists private;
revoke all on schema private from public;

create table public.hosts (
  id         uuid primary key references auth.users (id) on delete cascade,
  name       text not null,
  email      text not null unique,
  role       text not null default 'staff' check (role in ('owner', 'staff')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.bookings (
  id                uuid primary key default gen_random_uuid(),
  confirmation_code text not null unique
                    check (confirmation_code ~ '^[A-Z0-9-]{4,20}$'),
  source            text not null default 'airbnb' check (source in ('airbnb', 'direct')),
  lead_last_name    text not null check (btrim(lead_last_name) <> ''),
  check_in          date,
  check_out         date,
  adults            int check (adults between 1 and 30),
  status            text not null default 'link_sent'
                    check (status in ('link_sent', 'in_progress', 'checked_in', 'unmatched', 'visa_check')),
  arrival_window    text,
  purpose           text,
  coming_from       text,
  notes             text,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  -- A guest can start an unmatched booking before giving dates; nothing else can lack them.
  constraint bookings_dates_known
    check (status = 'unmatched' or (check_in is not null and check_out is not null and adults is not null)),
  -- The upper bound stops a mistyped year from keeping IDs for decades.
  constraint bookings_dates_sane
    check (check_out > check_in and check_out - check_in <= 90)
);
create index bookings_check_in_idx on public.bookings (check_in);

create table public.guests (
  id           uuid primary key default gen_random_uuid(),
  booking_id   uuid not null references public.bookings (id) on delete cascade,
  full_name    text not null,
  is_lead      boolean not null default false,
  nationality  text not null default 'indian' check (nationality in ('indian', 'foreign')),
  country      text,
  -- The ID type the guest picked, kept before any file is uploaded.
  doc_type     text check (doc_type in ('masked_aadhaar', 'passport', 'driving_licence', 'voter_id', 'passport_visa', 'oci_passport')),
  phone        text,
  email        text,
  home_address text,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
create index guests_booking_id_idx on public.guests (booking_id);
create unique index guests_one_lead_per_booking on public.guests (booking_id) where is_lead;

-- Documents and the log of who viewed them must outlive accidental deletes, or
-- files would be orphaned in storage: hence "restrict", not "cascade".
create table public.id_documents (
  id           uuid primary key default gen_random_uuid(),
  guest_id     uuid not null references public.guests (id) on delete restrict,
  doc_type     text not null check (doc_type in ('masked_aadhaar', 'passport', 'driving_licence', 'voter_id', 'passport_visa', 'oci_passport')),
  side         text not null check (side in ('front', 'back', 'passport_page', 'visa_page')),
  storage_path text not null unique,
  uploaded_at  timestamptz,
  delete_after date not null,
  deleted_at   timestamptz,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
create index id_documents_guest_id_idx on public.id_documents (guest_id);
create index id_documents_purge_idx on public.id_documents (delete_after) where deleted_at is null;

create table public.consents (
  id                   uuid primary key default gen_random_uuid(),
  booking_id           uuid not null references public.bookings (id) on delete cascade,
  rules_accepted       boolean not null,
  data_consent         boolean not null,
  signed_name          text not null,
  signed_at            timestamptz not null default now(),
  ip                   inet,
  user_agent           text,
  consent_text_version text not null,
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now()
);
create index consents_booking_id_idx on public.consents (booking_id);

-- Replaces the spec's form_c table: one row per booking with a foreign guest.
create table public.visa_checks (
  id         uuid primary key default gen_random_uuid(),
  booking_id uuid not null unique references public.bookings (id) on delete cascade,
  checked_at timestamptz,
  checked_by uuid references public.hosts (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index visa_checks_checked_by_idx on public.visa_checks (checked_by);

create table public.access_log (
  id             uuid primary key default gen_random_uuid(),
  host_id        uuid references public.hosts (id) on delete set null,
  id_document_id uuid not null references public.id_documents (id) on delete restrict,
  action         text not null default 'view' check (action in ('view')),
  at             timestamptz not null default now(),
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);
create index access_log_host_id_idx on public.access_log (host_id);
create index access_log_id_document_id_idx on public.access_log (id_document_id);

-- updated_at ---------------------------------------------------------------
create function private.touch_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end $$;

do $$
declare t text;
begin
  foreach t in array array['hosts','bookings','guests','id_documents','consents','visa_checks','access_log'] loop
    execute format('create trigger touch_updated_at before update on public.%I
                    for each row execute function private.touch_updated_at()', t);
  end loop;
end $$;

-- delete_after = check_out + 6 months --------------------------------------
-- Set here so no caller can forget it, and kept right if the stay dates change.
create function private.set_delete_after() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  select (b.check_out + interval '6 months')::date into new.delete_after
  from public.guests g join public.bookings b on b.id = g.booking_id
  where g.id = new.guest_id;
  if new.delete_after is null then
    raise exception 'Set the check-out date before adding ID documents';
  end if;
  return new;
end $$;
create trigger set_delete_after before insert on public.id_documents
  for each row execute function private.set_delete_after();

create function private.sync_delete_after() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.id_documents d
  set delete_after = (new.check_out + interval '6 months')::date
  from public.guests g
  where g.id = d.guest_id and g.booking_id = new.id and d.deleted_at is null;
  return null;
end $$;
create trigger sync_delete_after after update of check_out on public.bookings
  for each row when (new.check_out is distinct from old.check_out)
  execute function private.sync_delete_after();
