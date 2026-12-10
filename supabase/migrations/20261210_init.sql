-- ติดตั้งแล้วบนโปรเจกต์ Supabase "cd-player-web" (brqihthjssozwfucofqm) เมื่อ 10 ธ.ค. 2026 — ไม่ต้องรันซ้ำ
create table public.libraries (
  user_id uuid primary key default auth.uid() references auth.users(id) on delete cascade,
  data jsonb not null,
  updated_at timestamptz not null default now(),
  constraint libraries_size check (octet_length(data::text) < 3000000)
);
alter table public.libraries enable row level security;
create policy "own library select" on public.libraries for select to authenticated using ((select auth.uid()) = user_id);
create policy "own library insert" on public.libraries for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "own library update" on public.libraries for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "own library delete" on public.libraries for delete to authenticated using ((select auth.uid()) = user_id);

create table public.api_cache (key text primary key, value jsonb not null, created_at timestamptz not null default now());
alter table public.api_cache enable row level security;

create table public.rate_hits (ip text not null, bucket bigint not null, n int not null default 1, primary key (ip, bucket));
alter table public.rate_hits enable row level security;

create or replace function public.rate_hit(p_ip text, p_window int, p_max int)
returns boolean language plpgsql security definer set search_path = public as $$
declare b bigint := floor(extract(epoch from now()) / p_window); c int;
begin
  insert into rate_hits(ip, bucket, n) values (p_ip, b, 1)
  on conflict (ip, bucket) do update set n = rate_hits.n + 1 returning n into c;
  if random() < 0.01 then
    delete from rate_hits where bucket < b - 2;
    delete from api_cache where created_at < now() - interval '25 days';
  end if;
  return c <= p_max;
end $$;
revoke all on function public.rate_hit(text, int, int) from public, anon, authenticated;
