create table if not exists public.recaps (
 id uuid primary key, name text not null, theme text not null check(theme in ('pink','blue')),
 listed boolean not null default false, published boolean not null default false,
 answers jsonb not null, salt text not null, password_hash text not null,
 created_at timestamptz not null default now()
);
alter table public.recaps enable row level security;
revoke all on public.recaps from anon, authenticated;
grant all on public.recaps to service_role;
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values ('recap-photos','recap-photos',false,2000000,array['image/jpeg']) on conflict(id) do nothing;
