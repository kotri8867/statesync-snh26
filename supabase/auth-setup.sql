-- StateSync Studio: accounts, private workspaces and safe sharing.
-- Run ONCE in the Supabase SQL editor, after the first setup SQL (the one that created the workspaces table).
-- Before running: Authentication -> Sign In / Providers -> Email -> turn OFF "Confirm email".
--
-- The rules below are enforced by the DATABASE, not by the web page:
--   * Guest workspaces (owner is empty) stay open, like before.
--   * An account workspace can be read only by its owner and by people the owner shared it with.
--   * Only the owner (and members the owner promoted to editor) can change it. A viewer cannot.

-- 1) Who owns a workspace (one workspace per account)
alter table public.workspaces add column if not exists owner uuid references auth.users(id) on delete cascade;
create unique index if not exists workspaces_one_per_owner on public.workspaces(owner) where owner is not null;

-- 2) People a workspace was shared with
create table if not exists public.workspace_members (
  workspace_id text not null references public.workspaces(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  email text,
  role text not null default 'viewer' check (role in ('viewer', 'editor')),
  added_at timestamptz not null default now(),
  primary key (workspace_id, user_id)
);
alter table public.workspace_members enable row level security; -- no policies: only the functions below can touch it

-- 3) "What may I do in this workspace?"  ->  missing | open | owner | editor | viewer | private
create or replace function public.access_for(p_ws text) returns text
language sql stable security definer set search_path = public as $$
  select case
    when w.id is null then 'missing'
    when w.owner is null then 'open'
    when w.owner = auth.uid() then 'owner'
    else coalesce((select m.role from public.workspace_members m where m.workspace_id = w.id and m.user_id = auth.uid()), 'private')
  end
  from (select 1) x left join public.workspaces w on w.id = upper(p_ws)
$$;

-- 4) Row level security on the workspaces table
-- remove every older rule (whatever it was called), so the old "open to everyone" rule cannot stay behind
do $$ declare r record; begin
  for r in select policyname from pg_policies where schemaname = 'public' and tablename = 'workspaces' loop
    execute format('drop policy %I on public.workspaces', r.policyname);
  end loop;
end $$;
create policy ws_select on public.workspaces for select using (public.access_for(id) in ('open', 'owner', 'editor', 'viewer'));
create policy ws_insert on public.workspaces for insert with check (owner is null);
create policy ws_update on public.workspaces for update
  using (public.access_for(id) in ('open', 'owner', 'editor'))
  with check (public.access_for(id) in ('open', 'owner', 'editor'));

-- Column-level grants: nobody can change the owner column from the browser
revoke all on public.workspaces from anon, authenticated;
grant select on public.workspaces to anon, authenticated;
grant insert (id, state, version, device, updated_at) on public.workspaces to anon, authenticated;
grant update (state, version, device, updated_at) on public.workspaces to anon, authenticated;

-- 5) Functions the web application calls
create or replace function public.my_workspace(p_state jsonb default null) returns text
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); wid text;
begin
  if uid is null then raise exception 'not signed in'; end if;
  select id into wid from public.workspaces where owner = uid;
  if wid is not null then return wid; end if;
  loop
    wid := upper(substr(md5(random()::text || clock_timestamp()::text), 1, 8));
    exit when not exists (select 1 from public.workspaces where id = wid);
  end loop;
  begin
    insert into public.workspaces (id, state, version, device, updated_at, owner)
    values (wid, coalesce(p_state, '{}'::jsonb), 1, 'Account', now(), uid);
  exception when unique_violation then
    select id into wid from public.workspaces where owner = uid; -- two tabs asked at once
  end;
  return wid;
end $$;

create or replace function public.join_workspace(p_ws text) returns text
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); w public.workspaces%rowtype;
begin
  if uid is null then raise exception 'not signed in'; end if;
  select * into w from public.workspaces where id = upper(p_ws);
  if not found or w.owner is null or w.owner = uid then return public.access_for(p_ws); end if;
  insert into public.workspace_members (workspace_id, user_id, email, role)
  values (w.id, uid, (select u.email from auth.users u where u.id = uid), 'viewer')
  on conflict do nothing;
  return public.access_for(p_ws);
end $$;

create or replace function public.list_members(p_ws text)
returns table (user_id uuid, email text, role text, added_at timestamptz)
language sql stable security definer set search_path = public as $$
  select m.user_id, m.email, m.role, m.added_at
  from public.workspace_members m
  where m.workspace_id = upper(p_ws) and public.access_for(p_ws) = 'owner'
  order by m.added_at
$$;

create or replace function public.set_member_role(p_ws text, p_user uuid, p_role text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if public.access_for(p_ws) <> 'owner' then raise exception 'only the owner can change roles'; end if;
  update public.workspace_members set role = p_role where workspace_id = upper(p_ws) and user_id = p_user;
end $$;

create or replace function public.remove_member(p_ws text, p_user uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if public.access_for(p_ws) <> 'owner' and p_user <> auth.uid() then raise exception 'not allowed'; end if;
  delete from public.workspace_members where workspace_id = upper(p_ws) and user_id = p_user;
end $$;

revoke execute on function public.access_for(text), public.my_workspace(jsonb), public.join_workspace(text),
  public.list_members(text), public.set_member_role(text, uuid, text), public.remove_member(text, uuid) from public;
grant execute on function public.access_for(text) to anon, authenticated;
grant execute on function public.my_workspace(jsonb), public.join_workspace(text), public.list_members(text),
  public.set_member_role(text, uuid, text), public.remove_member(text, uuid) to authenticated;
