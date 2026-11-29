create extension if not exists pgcrypto;

create table public.projects (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  name text not null default 'Untitled App' check (char_length(name) between 1 and 80),
  description text,
  status text not null default 'draft' check (status in ('draft', 'building', 'ready', 'failed')),
  current_version_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.build_runs (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  status text not null check (status in ('queued', 'planning', 'architecting', 'awaiting_approval', 'generating', 'validating', 'reviewing', 'completed', 'failed', 'cancelled')),
  current_stage text not null,
  user_request text not null check (char_length(user_request) between 1 and 12000),
  mode text not null default 'create' check (mode in ('create', 'modify')),
  prd jsonb,
  architecture jsonb,
  candidate_files jsonb,
  validation jsonb,
  review jsonb,
  retry_count integer not null default 0 check (retry_count between 0 and 2),
  repair_count integer not null default 0 check (repair_count between 0 and 1),
  idempotency_key text not null,
  lease_expires_at timestamptz,
  error_message text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  completed_at timestamptz,
  unique(project_id, idempotency_key)
);

create unique index build_runs_one_active_per_project
on public.build_runs(project_id)
where status in ('queued', 'planning', 'architecting', 'awaiting_approval', 'generating', 'validating', 'reviewing');

create table public.project_messages (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  run_id uuid references public.build_runs(id) on delete set null,
  role text not null check (role in ('user', 'assistant', 'agent', 'system')),
  agent_name text,
  content text not null,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create table public.run_events (
  id bigint generated always as identity primary key,
  run_id uuid not null references public.build_runs(id) on delete cascade,
  event_type text not null,
  stage text,
  agent_name text,
  message text,
  payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create table public.project_versions (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  version_no integer not null check (version_no > 0),
  parent_version_id uuid references public.project_versions(id) on delete set null,
  source_run_id uuid references public.build_runs(id) on delete set null,
  status text not null default 'ready' check (status in ('draft', 'ready')),
  files jsonb not null,
  prd jsonb,
  architecture jsonb,
  review jsonb,
  change_summary text,
  created_at timestamptz not null default now(),
  unique(project_id, version_no),
  unique(id, project_id)
);

alter table public.projects
  add constraint projects_current_version_fk
  foreign key (current_version_id, id) references public.project_versions(id, project_id);

create table public.project_shares (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  version_id uuid not null,
  token_hash text not null unique,
  revoked_at timestamptz,
  created_at timestamptz not null default now(),
  foreign key (version_id, project_id) references public.project_versions(id, project_id) on delete cascade
);

create table public.app_data (
  project_id uuid not null references public.projects(id) on delete cascade,
  key text not null check (char_length(key) between 1 and 80),
  value jsonb not null,
  updated_at timestamptz not null default now(),
  primary key(project_id, key)
);

create index projects_owner_updated_idx on public.projects(owner_id, updated_at desc);
create index build_runs_project_created_idx on public.build_runs(project_id, created_at desc);
create index project_messages_project_created_idx on public.project_messages(project_id, created_at);
create index run_events_run_id_idx on public.run_events(run_id, id);
create index project_versions_project_version_idx on public.project_versions(project_id, version_no desc);

create or replace function public.set_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create trigger projects_set_updated_at before update on public.projects
for each row execute function public.set_updated_at();
create trigger build_runs_set_updated_at before update on public.build_runs
for each row execute function public.set_updated_at();
create trigger app_data_set_updated_at before update on public.app_data
for each row execute function public.set_updated_at();

create or replace function public.enforce_app_data_quota()
returns trigger language plpgsql as $$
declare
  v_existing_bytes integer;
  v_new_bytes integer;
begin
  perform pg_advisory_xact_lock(hashtext(new.project_id::text));
  v_new_bytes := octet_length(new.value::text);
  if v_new_bytes > 16384 then raise exception 'APP_DATA_VALUE_TOO_LARGE'; end if;
  select coalesce(sum(octet_length(value::text)), 0) into v_existing_bytes
  from public.app_data
  where project_id = new.project_id and key <> new.key;
  if v_existing_bytes + v_new_bytes > 100000 then raise exception 'APP_DATA_PROJECT_QUOTA_EXCEEDED'; end if;
  return new;
end;
$$;

create trigger app_data_enforce_quota before insert or update on public.app_data
for each row execute function public.enforce_app_data_quota();

-- Atomic version commit: a failed candidate never replaces the last good version.
create or replace function public.commit_project_version(
  p_project_id uuid,
  p_run_id uuid,
  p_files jsonb,
  p_prd jsonb,
  p_architecture jsonb,
  p_review jsonb,
  p_change_summary text,
  p_parent_version_id uuid default null
)
returns uuid
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_version_id uuid;
  v_version_no integer;
begin
  perform 1 from public.projects where id = p_project_id for update;
  if not found then raise exception 'PROJECT_NOT_FOUND'; end if;

  if p_parent_version_id is not null and not exists (select 1 from public.project_versions where id = p_parent_version_id and project_id = p_project_id) then
    raise exception 'PARENT_VERSION_NOT_FOUND';
  end if;
  if p_run_id is not null and not exists (select 1 from public.build_runs where id = p_run_id and project_id = p_project_id) then
    raise exception 'RUN_NOT_FOUND';
  end if;

  select coalesce(max(version_no), 0) + 1 into v_version_no
  from public.project_versions where project_id = p_project_id;

  insert into public.project_versions (
    project_id, version_no, parent_version_id, source_run_id,
    status, files, prd, architecture, review, change_summary
  ) values (
    p_project_id, v_version_no, p_parent_version_id, p_run_id,
    'ready', p_files, p_prd, p_architecture, p_review, p_change_summary
  ) returning id into v_version_id;

  update public.projects
  set current_version_id = v_version_id, status = 'ready'
  where id = p_project_id;

  if p_run_id is not null then
    update public.build_runs
    set status = 'completed', current_stage = 'completed', completed_at = now(), lease_expires_at = null, error_message = null
    where id = p_run_id and project_id = p_project_id;
  end if;

  return v_version_id;
end;
$$;

alter table public.projects enable row level security;
alter table public.build_runs enable row level security;
alter table public.project_messages enable row level security;
alter table public.run_events enable row level security;
alter table public.project_versions enable row level security;
alter table public.project_shares enable row level security;
alter table public.app_data enable row level security;

create policy "owners manage projects" on public.projects
for all to authenticated
using (owner_id = (select auth.uid()))
with check (owner_id = (select auth.uid()));

create policy "owners manage build runs" on public.build_runs
for all to authenticated
using (exists (select 1 from public.projects p where p.id = project_id and p.owner_id = (select auth.uid())))
with check (exists (select 1 from public.projects p where p.id = project_id and p.owner_id = (select auth.uid())));

create policy "owners manage project messages" on public.project_messages
for all to authenticated
using (exists (select 1 from public.projects p where p.id = project_id and p.owner_id = (select auth.uid())))
with check (exists (select 1 from public.projects p where p.id = project_id and p.owner_id = (select auth.uid())));

create policy "owners read run events" on public.run_events
for select to authenticated
using (exists (
  select 1 from public.build_runs r
  join public.projects p on p.id = r.project_id
  where r.id = run_id and p.owner_id = (select auth.uid())
));
create policy "owners append run events" on public.run_events
for insert to authenticated
with check (exists (
  select 1 from public.build_runs r
  join public.projects p on p.id = r.project_id
  where r.id = run_id and p.owner_id = (select auth.uid())
));

create policy "owners read project versions" on public.project_versions
for select to authenticated
using (exists (select 1 from public.projects p where p.id = project_id and p.owner_id = (select auth.uid())));

create policy "owners create project versions" on public.project_versions
for insert to authenticated
with check (exists (select 1 from public.projects p where p.id = project_id and p.owner_id = (select auth.uid())));

create policy "owners manage project shares" on public.project_shares
for all to authenticated
using (exists (select 1 from public.projects p where p.id = project_id and p.owner_id = (select auth.uid())))
with check (exists (select 1 from public.projects p where p.id = project_id and p.owner_id = (select auth.uid())));

create policy "owners manage app data" on public.app_data
for all to authenticated
using (exists (select 1 from public.projects p where p.id = project_id and p.owner_id = (select auth.uid())))
with check (exists (select 1 from public.projects p where p.id = project_id and p.owner_id = (select auth.uid())));


-- Table privileges are still constrained by the RLS policies above.
grant usage on schema public to authenticated;
grant select, insert, update, delete on public.projects, public.build_runs, public.project_messages, public.run_events, public.project_versions, public.project_shares, public.app_data to authenticated;
grant usage, select on all sequences in schema public to authenticated;
grant execute on function public.commit_project_version(uuid, uuid, jsonb, jsonb, jsonb, jsonb, text, uuid) to authenticated;
