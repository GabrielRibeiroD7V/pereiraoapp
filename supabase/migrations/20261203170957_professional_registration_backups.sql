begin;

create table public.professional_registration_backups (
  user_id uuid primary key references auth.users(id) on delete cascade,
  data jsonb not null check (jsonb_typeof(data) = 'object' and octet_length(data::text) <= 48000),
  updated_at timestamptz not null default now()
);

alter table public.professional_registration_backups enable row level security;
revoke all on public.professional_registration_backups from public, anon, authenticated;
grant select, insert, update, delete on public.professional_registration_backups to authenticated;

create policy own_professional_registration_backup
on public.professional_registration_backups for all to authenticated
using (user_id = (select auth.uid()))
with check (user_id = (select auth.uid()));

commit;
