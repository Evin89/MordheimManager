-- §49 Campaign ledger. Forward-looking and off by default.
-- In future bulk data migrations, disable warbands_log_ledger alongside warbands_log_edit.

alter table public.campaigns
  add column ledger_enabled boolean not null default false,
  add column ledger_enabled_at timestamptz,
  add column ledger_disabled_at timestamptz,
  add column ledger_enabled_by uuid references public.profiles(id) on delete set null;

create index campaigns_ledger_enabled_by_idx on public.campaigns (ledger_enabled_by);

create function public.campaigns_stamp_ledger_enabled()
returns trigger language plpgsql set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    new.ledger_enabled := false;
    new.ledger_enabled_at := null;
    new.ledger_disabled_at := null;
    new.ledger_enabled_by := null;
  else
    new.ledger_enabled_at := old.ledger_enabled_at;
    new.ledger_disabled_at := old.ledger_disabled_at;
    new.ledger_enabled_by := old.ledger_enabled_by;
    if new.ledger_enabled and not old.ledger_enabled then
      new.ledger_enabled_at := now();
      new.ledger_enabled_by := auth.uid();
    elsif old.ledger_enabled and not new.ledger_enabled then
      new.ledger_disabled_at := now();
    end if;
  end if;
  return new;
end;
$$;

create trigger campaigns_stamp_ledger_enabled
  before insert or update on public.campaigns
  for each row execute function public.campaigns_stamp_ledger_enabled();

create function public.ledger_snapshot(d jsonb)
returns jsonb language sql immutable set search_path = public as $$
  with models(id, snapshot) as (
    select model->>'id', jsonb_build_object(
      'k', 'hero', 'name', model->>'name', 'unit', model->>'unitType',
      'status', model->>'status',
      'xp', coalesce(nullif(model->>'xp', '')::int, 0),
      'adv', coalesce((select jsonb_agg(item->>'detail' order by item->>'detail')
        from jsonb_array_elements(coalesce(model->'advances', '[]')) item), '[]'),
      'eq', coalesce((select jsonb_agg(item->>'name' order by item->>'name')
        from jsonb_array_elements(coalesce(model->'equipment', '[]')) item), '[]'),
      'inj', coalesce((select jsonb_agg(item->>'name' order by item->>'name')
        from jsonb_array_elements(coalesce(model->'injuries', '[]')) item), '[]'),
      'skills', coalesce((select jsonb_agg(item order by item)
        from jsonb_array_elements(coalesce(model->'skills', '[]')) item), '[]'),
      'spells', coalesce((select jsonb_agg(item order by item)
        from jsonb_array_elements(coalesce(model->'spells', '[]')) item), '[]')
    )
    from jsonb_array_elements(coalesce(d->'heroes', '[]')) model
    union all
    select model->>'id', jsonb_build_object(
      'k', 'hench', 'name', model->>'groupName', 'unit', model->>'unitType',
      'count', coalesce(nullif(model->>'count', '')::int, 0),
      'xp', coalesce(nullif(model->>'xp', '')::int, 0),
      'adv', coalesce((select jsonb_agg(item->>'detail' order by item->>'detail')
        from jsonb_array_elements(coalesce(model->'advances', '[]')) item), '[]'),
      'eq', coalesce((select jsonb_agg(item->>'name' order by item->>'name')
        from jsonb_array_elements(coalesce(model->'equipment', '[]')) item), '[]')
    )
    from jsonb_array_elements(coalesce(d->'henchmenGroups', '[]')) model
    union all
    select model->>'id', jsonb_build_object(
      'k', 'sword', 'name', model->>'name', 'unit', model->>'type',
      'status', model->>'status',
      'xp', coalesce(nullif(model->>'xp', '')::int, 0),
      'adv', coalesce((select jsonb_agg(item->>'detail' order by item->>'detail')
        from jsonb_array_elements(coalesce(model->'advances', '[]')) item), '[]'),
      'eq', coalesce((select jsonb_agg(item->>'name' order by item->>'name')
        from jsonb_array_elements(coalesce(model->'equipment', '[]')) item), '[]'),
      'inj', coalesce((select jsonb_agg(item->>'name' order by item->>'name')
        from jsonb_array_elements(coalesce(model->'injuries', '[]')) item), '[]'),
      'skills', coalesce((select jsonb_agg(item order by item)
        from jsonb_array_elements(coalesce(model->'skills', '[]')) item), '[]'),
      'spells', coalesce((select jsonb_agg(item order by item)
        from jsonb_array_elements(coalesce(model->'spells', '[]')) item), '[]')
    )
    from jsonb_array_elements(coalesce(d->'hiredSwords', '[]')) model
  )
  select jsonb_build_object(
    'name', d->>'name',
    'gold', coalesce(nullif(d->>'gold', '')::int, 0),
    'shards', coalesce(nullif(d->>'wyrdstoneShards', '')::int, 0),
    'treasury', coalesce((select jsonb_agg(item->>'name' order by item->>'name')
      from jsonb_array_elements(coalesce(d->'treasury', '[]')) item), '[]'),
    'models', coalesce((select jsonb_object_agg(id, snapshot) from models where id is not null), '{}'),
    'modelOrder', coalesce((
      select jsonb_agg(model->>'id' order by position)
      from jsonb_array_elements(coalesce(d->'heroes', '[]') ||
        coalesce(d->'henchmenGroups', '[]') || coalesce(d->'hiredSwords', '[]'))
        with ordinality as roster(model, position)
      where model->>'id' is not null
    ), '[]')
  );
$$;

create table public.warband_ledger (
  id bigint generated always as identity primary key,
  warband_id uuid not null references public.warbands (id) on delete cascade,
  campaign_id uuid not null references public.campaigns (id) on delete cascade,
  owner_id uuid not null references public.profiles (id) on delete cascade,
  source text not null check (source in ('battle', 'undo', 'edit')),
  before jsonb not null,
  after jsonb not null,
  edit_count integer not null default 1,
  first_at timestamptz not null default now(),
  last_at timestamptz not null default now()
);

create index warband_ledger_owner_idx on public.warband_ledger (owner_id);
create index warband_ledger_campaign_idx on public.warband_ledger (campaign_id, last_at desc, id desc);
create index warband_ledger_warband_idx on public.warband_ledger (warband_id, last_at desc, id desc);

alter table public.warband_ledger enable row level security;
revoke all on public.warband_ledger from public, anon, authenticated;
grant select on public.warband_ledger to authenticated;

create policy "warband_ledger_select" on public.warband_ledger
  for select to authenticated using (
    exists (select 1 from public.warbands w where w.id = warband_id and w.deleted_at is null)
    and (
      owner_id = (select auth.uid())
      or exists (select 1 from public.campaigns c where c.id = campaign_id and c.ledger_enabled)
    )
  );

create function public.log_warband_ledger()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_source text;
  v_before jsonb;
  v_after jsonb;
  v_last public.warband_ledger;
  v_enabled_at timestamptz;
begin
  if new.campaign_id is null or new.deleted_at is not null then
    return null;
  end if;

  select c.ledger_enabled_at into v_enabled_at
    from public.campaigns c where c.id = new.campaign_id and c.ledger_enabled;
  if not found then
    return null;
  end if;

  if new.previous_data_at is not null
     and new.previous_data_at is distinct from old.previous_data_at then
    v_source := 'battle';
  elsif old.previous_data_at is not null and new.previous_data_at is null then
    v_source := 'undo';
  else
    v_source := 'edit';
  end if;

  v_before := public.ledger_snapshot(old.data);
  v_after := public.ledger_snapshot(new.data);
  if (v_before - 'modelOrder') = (v_after - 'modelOrder') then
    return null;
  end if;

  if v_source = 'edit' and old.campaign_id = new.campaign_id then
    select * into v_last from public.warband_ledger l
      where l.warband_id = new.id
      order by l.last_at desc, l.id desc limit 1;

    if found and v_last.source = 'edit'
       and v_last.campaign_id = new.campaign_id
       and v_last.last_at >= v_enabled_at
       and (v_last.after - 'modelOrder') = (v_before - 'modelOrder')
       and v_last.last_at > now() - interval '10 minutes' then
      if (v_last.before - 'modelOrder') = (v_after - 'modelOrder') then
        delete from public.warband_ledger where id = v_last.id;
      else
        update public.warband_ledger
          set after = v_after, last_at = now(), edit_count = edit_count + 1
          where id = v_last.id;
      end if;
      return null;
    end if;
  end if;

  insert into public.warband_ledger (warband_id, campaign_id, owner_id, source, before, after)
    values (new.id, new.campaign_id, new.owner_id, v_source, v_before, v_after);
  return null;
exception when others then
  raise warning 'warband_ledger: %', sqlerrm;
  return null;
end;
$$;

revoke all on function public.log_warband_ledger() from public, anon, authenticated;

create trigger warbands_log_ledger
  after update on public.warbands
  for each row
  when (old.data is distinct from new.data)
  execute function public.log_warband_ledger();

create or replace function public.purge_old_audit_logs(
  p_retention interval default interval '3 years'
)
returns table (edits_purged integer, rating_points_purged integer)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_edits integer;
  v_rating integer;
begin
  delete from public.warband_edits
  where edited_at < now() - p_retention;
  get diagnostics v_edits = row_count;

  delete from public.warband_rating_history
  where recorded_at < now() - p_retention;
  get diagnostics v_rating = row_count;

  delete from public.warband_ledger
  where last_at < now() - p_retention;

  return query select v_edits, v_rating;
end;
$$;
