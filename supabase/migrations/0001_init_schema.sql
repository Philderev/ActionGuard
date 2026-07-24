-- ActionGuard MVP schema: connections, actions, snapshots, audit_events.
-- See docs/ActionGuard_Vibe_Coding_Plan.md section 4 for the source spec.

create table connections (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  provider text not null,
  encrypted_access_token text not null,
  encrypted_refresh_token text,
  token_expiry timestamptz,
  created_at timestamptz default now(),
  -- One connection per provider per user, so the OAuth callback can safely upsert.
  unique (user_id, provider)
);

create table actions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  connection_id uuid not null references connections(id) on delete cascade,
  operation text not null,
  spreadsheet_id text not null,
  sheet_range text not null,
  reason text,
  status text not null default 'pending',
  risk_level text not null default 'low',
  requested_at timestamptz default now(),
  approved_at timestamptz,
  rejected_at timestamptz,
  executed_at timestamptz,
  rolled_back_at timestamptz,
  error_message text
);

create index actions_user_id_status_idx on actions (user_id, status);

create table snapshots (
  id uuid primary key default gen_random_uuid(),
  action_id uuid not null references actions(id) on delete cascade,
  original_values jsonb not null,
  proposed_values jsonb not null,
  created_at timestamptz default now(),
  -- Exactly one snapshot per action; approve/rollback logic assumes this.
  unique (action_id)
);

create table audit_events (
  id uuid primary key default gen_random_uuid(),
  action_id uuid references actions(id) on delete cascade,
  user_id uuid references auth.users(id) on delete set null,
  event_type text not null,
  event_data jsonb,
  created_at timestamptz default now()
);

create index audit_events_action_id_idx on audit_events (action_id);
