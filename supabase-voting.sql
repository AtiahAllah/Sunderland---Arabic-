-- Run this once in Supabase SQL Editor.
create table if not exists public.safc_votes (
  id uuid primary key default gen_random_uuid(),
  match_id text not null,
  player_name text not null,
  voter_id uuid not null,
  created_at timestamptz not null default now(),
  constraint safc_votes_one_per_browser unique (match_id, voter_id)
);

alter table public.safc_votes enable row level security;

drop policy if exists "Allow public vote inserts" on public.safc_votes;
create policy "Allow public vote inserts"
on public.safc_votes for insert
to anon, authenticated
with check (
  length(match_id) between 1 and 120
  and length(player_name) between 1 and 100
);

grant insert on public.safc_votes to anon, authenticated;

create or replace function public.get_safc_vote_results(p_match_id text)
returns table(player_name text, votes bigint)
language sql
stable
security definer
set search_path = public
as $$
  select v.player_name, count(*)::bigint as votes
  from public.safc_votes v
  where v.match_id = p_match_id
  group by v.player_name
  order by votes desc, v.player_name asc;
$$;

revoke all on function public.get_safc_vote_results(text) from public;
grant execute on function public.get_safc_vote_results(text) to anon, authenticated;
