-- Kochbuch: Datenbank-Schema für Supabase
-- Im Supabase-Dashboard unter "SQL Editor" → "New query" einfügen und "Run" klicken.

-- 1) Tabelle für Rezepte
create table if not exists public.recipes (
  id          uuid primary key default gen_random_uuid(),
  title       text not null,
  servings    int,
  prep_min    int,
  total_min   int,
  tags        text[] not null default '{}',
  ingredients jsonb  not null default '[]',   -- [{group:"…"} | {name:"…", amount:"…"}]
  steps       jsonb  not null default '[]',   -- ["Schritt 1", "Schritt 2", …]
  notes       text   not null default '',
  image_path  text,                           -- Pfad im Storage-Bucket "bilder"
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  updated_by  uuid default auth.uid()
);

create or replace function public.touch_updated_at() returns trigger
language plpgsql as $$
begin
  new.updated_at := now();
  new.updated_by := auth.uid();
  return new;
end $$;

drop trigger if exists recipes_touch on public.recipes;
create trigger recipes_touch before update on public.recipes
  for each row execute function public.touch_updated_at();

-- 2) Zugriff: nur eingeloggte Benutzer (Registrierung wird im Dashboard deaktiviert,
--    es gibt also nur die zwei Konten, die du selbst anlegst)
alter table public.recipes enable row level security;

-- Neue Supabase-Projekte geben Tabellen nicht mehr automatisch frei
grant usage on schema public to authenticated;
grant select, insert, update, delete on public.recipes to authenticated;

drop policy if exists "eingeloggt: alles" on public.recipes;
create policy "eingeloggt: alles" on public.recipes
  for all to authenticated using (true) with check (true);

-- 3) Privater Bucket für Bilder
insert into storage.buckets (id, name, public)
values ('bilder', 'bilder', false)
on conflict (id) do nothing;

drop policy if exists "bilder lesen"     on storage.objects;
drop policy if exists "bilder hochladen" on storage.objects;
drop policy if exists "bilder ändern"    on storage.objects;
drop policy if exists "bilder löschen"   on storage.objects;

create policy "bilder lesen"     on storage.objects for select to authenticated using (bucket_id = 'bilder');
create policy "bilder hochladen" on storage.objects for insert to authenticated with check (bucket_id = 'bilder');
create policy "bilder ändern"    on storage.objects for update to authenticated using (bucket_id = 'bilder');
create policy "bilder löschen"   on storage.objects for delete to authenticated using (bucket_id = 'bilder');
