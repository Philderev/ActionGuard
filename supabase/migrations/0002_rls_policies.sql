-- Row Level Security: a user may only read/write their own rows.
-- External automations must go through the authenticated API, never bypass ownership checks.

alter table connections enable row level security;
alter table actions enable row level security;
alter table snapshots enable row level security;
alter table audit_events enable row level security;

-- connections
create policy "connections_select_own" on connections
  for select using (user_id = auth.uid());
create policy "connections_insert_own" on connections
  for insert with check (user_id = auth.uid());
create policy "connections_update_own" on connections
  for update using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "connections_delete_own" on connections
  for delete using (user_id = auth.uid());

-- actions
create policy "actions_select_own" on actions
  for select using (user_id = auth.uid());
create policy "actions_insert_own" on actions
  for insert with check (user_id = auth.uid());
create policy "actions_update_own" on actions
  for update using (user_id = auth.uid()) with check (user_id = auth.uid());

-- snapshots (no user_id column; ownership is via the parent action)
create policy "snapshots_select_own" on snapshots
  for select using (
    exists (
      select 1 from actions
      where actions.id = snapshots.action_id
        and actions.user_id = auth.uid()
    )
  );
create policy "snapshots_insert_own" on snapshots
  for insert with check (
    exists (
      select 1 from actions
      where actions.id = snapshots.action_id
        and actions.user_id = auth.uid()
    )
  );

-- audit_events
create policy "audit_events_select_own" on audit_events
  for select using (user_id = auth.uid());
create policy "audit_events_insert_own" on audit_events
  for insert with check (user_id = auth.uid());
