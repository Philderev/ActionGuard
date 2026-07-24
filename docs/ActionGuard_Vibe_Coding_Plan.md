# ActionGuard Vibe Coding Plan

A practical build plan for a one-person founder using AI-assisted coding. Temporary product name: **ActionGuard**.

## 0. Product Boundary

Build only one protected workflow first:

> An external automation proposes a Google Sheets update. ActionGuard captures current values, shows a before-and-after preview, lets the user approve or reject, executes approved changes, and can restore the captured original values.

Do not build Gmail, CRM integrations, full billing, agency workspaces, mobile apps, or universal rollback in the first version.

## 1. Tech Stack

- Next.js with TypeScript
- Supabase Auth and PostgreSQL
- Google Sheets API
- Zod for request validation
- Vercel for hosting
- Stripe Payment Links later, not in the first prototype
- Private GitHub repo

## 2. Repo Setup

```bash
npx create-next-app -e with-supabase actionguard
cd actionguard
npm install googleapis zod
npm run dev
```

Recommended repository name:

```text
actionguard-mvp
```

## 3. Folder Structure

```text
actionguard/
  app/
    page.tsx
    login/page.tsx
    dashboard/page.tsx
    actions/[id]/page.tsx
    connections/google/page.tsx
    api/
      actions/route.ts
      actions/[id]/approve/route.ts
      actions/[id]/reject/route.ts
      actions/[id]/rollback/route.ts
      google/oauth/start/route.ts
      google/oauth/callback/route.ts
  components/
    ActionDiffTable.tsx
    ActionStatusBadge.tsx
    ConfirmRollbackModal.tsx
    DashboardShell.tsx
  lib/
    auth.ts
    googleSheets.ts
    riskRules.ts
    encryption.ts
    audit.ts
    validators.ts
    supabaseServer.ts
  supabase/
    migrations/
  tests/
    sheets-read-write.test.ts
    action-approval.test.ts
```

## 4. Database Schema

### connections

```sql
create table connections (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  provider text not null,
  encrypted_access_token text not null,
  encrypted_refresh_token text,
  token_expiry timestamptz,
  created_at timestamptz default now()
);
```

### actions

```sql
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
```

### snapshots

```sql
create table snapshots (
  id uuid primary key default gen_random_uuid(),
  action_id uuid not null references actions(id) on delete cascade,
  original_values jsonb not null,
  proposed_values jsonb not null,
  created_at timestamptz default now()
);
```

### audit_events

```sql
create table audit_events (
  id uuid primary key default gen_random_uuid(),
  action_id uuid references actions(id) on delete cascade,
  user_id uuid references auth.users(id) on delete set null,
  event_type text not null,
  event_data jsonb,
  created_at timestamptz default now()
);
```

## 5. Row Level Security

Enable RLS on all custom tables.

Basic rule:

```sql
alter table connections enable row level security;
alter table actions enable row level security;
alter table snapshots enable row level security;
alter table audit_events enable row level security;
```

Create policies so a logged-in user can only read and write records where `user_id = auth.uid()`.

Important: external automation requests should not bypass ownership checks. Use a server-side API key per user or per workspace later.

## 6. MVP API Contract

### Create proposed action

```http
POST /api/actions
```

Request:

```json
{
  "connectionId": "connection_uuid",
  "operation": "update_values",
  "spreadsheetId": "spreadsheet_id",
  "range": "Customers!C2:C20",
  "values": [["Inactive"], ["Inactive"]],
  "reason": "No response after 90 days"
}
```

Response:

```json
{
  "actionId": "action_uuid",
  "status": "pending",
  "riskLevel": "medium",
  "approvalUrl": "https://your-app.com/actions/action_uuid"
}
```

Backend steps:

1. Validate payload with Zod.
2. Confirm `connectionId` belongs to the authenticated user or valid API key owner.
3. Use Google Sheets API to read current values.
4. Save action and snapshot.
5. Return approval URL.

### Approve action

```http
POST /api/actions/:id/approve
```

Backend steps:

1. Confirm user owns the action.
2. Confirm action is still pending.
3. Re-read current Sheet values.
4. Compare current values with snapshot original values.
5. If values changed, return `review_required` instead of executing.
6. Write proposed values.
7. Mark action as executed.
8. Add audit event.

### Reject action

```http
POST /api/actions/:id/reject
```

Backend steps:

1. Confirm ownership.
2. Confirm pending status.
3. Mark as rejected.
4. Add audit event.

### Rollback action

```http
POST /api/actions/:id/rollback
```

Backend steps:

1. Confirm ownership.
2. Confirm action was executed.
3. Re-read current values.
4. Show warning if current values differ from proposed values.
5. Require explicit confirmation.
6. Write original values back.
7. Mark as rolled_back.
8. Add audit event.

## 7. Core UI Screens

### Login

- Email login
- Google sign-in optional later
- Clear message: private beta only

### Dashboard

- Pending actions
- Executed actions
- Rejected actions
- Rolled-back actions
- Google connection status

### Connect Google

- Connect account
- Connection status
- Disconnect button
- Scope explanation

### Action Review

- Spreadsheet ID
- Range
- Reason
- Risk level
- Original values table
- Proposed values table
- Approve button
- Reject button

### Action History

- Event timeline
- Requested
- Approved
- Executed
- Rolled back
- Failed

## 8. Risk Rules for Version 1

Use deterministic rules first. Do not rely on AI risk scoring.

```ts
function classifyRisk(input: ProposedSheetAction) {
  const changedRows = input.values.length;
  const changedCells = input.values.flat().length;

  if (changedCells > 100) return 'high';
  if (changedRows > 25) return 'medium';
  if (input.range.toLowerCase().includes('price')) return 'high';
  if (input.range.toLowerCase().includes('status')) return 'medium';
  return 'low';
}
```

## 9. Vibe Coding Prompts

Use these prompts with your AI coding assistant. Give one task at a time.

### Prompt 1: Project architecture

```text
You are a senior Next.js and Supabase engineer. I am building a private beta SaaS called ActionGuard. It protects Google Sheets automations by capturing original values, showing a before-and-after preview, requiring approval, executing approved changes, and restoring captured values later. Build the architecture for the MVP only. Do not add Gmail, billing, teams, agency features, or unrelated CRM features. Create a clean folder structure, database schema, and implementation order. Use TypeScript, Next.js App Router, Supabase, Zod, and Google Sheets API.
```

### Prompt 2: Database migration

```text
Create Supabase SQL migrations for the MVP. I need connections, actions, snapshots, and audit_events. Enable RLS and write basic policies so users only access their own records. Add indexes for user_id, action status, and created dates. Do not overbuild teams or workspaces yet.
```

### Prompt 3: Google Sheets service

```text
Create a TypeScript service file called lib/googleSheets.ts. It should accept OAuth credentials server-side, read a spreadsheet range, update a spreadsheet range, and return clear errors. Use the googleapis package. Do not expose tokens to the browser. Include typed input and output interfaces.
```

### Prompt 4: Create action endpoint

```text
Create the POST /api/actions endpoint for ActionGuard. Validate the request with Zod. Confirm the connection belongs to the user. Read the original Google Sheets values. Save an action row and a snapshot row. Return actionId, status, riskLevel, and approvalUrl. Include good error handling and audit event creation.
```

### Prompt 5: Approval page

```text
Build the app/actions/[id]/page.tsx review screen. It should show action status, risk level, spreadsheet ID, range, reason, original values, proposed values, and buttons to approve or reject. Keep the UI clean, simple, and responsive. Do not use complex animations.
```

### Prompt 6: Rollback logic

```text
Build rollback logic for ActionGuard. Only executed actions can be rolled back. Before rollback, re-read the current range. If current values differ from the proposed values, return a warning and require explicit confirmation. Rollback should write the original snapshot values back to the same range and record an audit event.
```

### Prompt 7: Security review

```text
Review this code for a solo-founder MVP security baseline. Focus on OAuth token handling, server-only secrets, Supabase RLS, ownership checks, action approval bypass risks, logging of sensitive data, and error messages. Do not rewrite everything. Give prioritized fixes.
```

## 10. Security Rules

- Never paste real OAuth secrets into AI tools.
- Never expose Google tokens in client components.
- Encrypt stored tokens.
- Use least-privilege Google scopes.
- Keep audit logs, but avoid logging full sensitive spreadsheet contents if not needed.
- Require ownership checks in every API route.
- Do not allow external automations to execute directly.
- Compare current values before approve and rollback.
- Make rollback warnings explicit.

## 11. Build Order

### Week 1

- Landing page
- Waitlist form
- 10 customer interviews
- Google Cloud test project
- Google Sheets API quickstart

### Week 2

- Local read/update/restore script
- Supabase project
- Auth working
- Basic database migrations

### Week 3

- Google connection flow
- Create action endpoint
- Snapshot original values
- Dashboard list of pending actions

### Week 4

- Action review screen
- Approve and reject endpoints
- Execute approved Sheet update
- Audit timeline

### Week 5

- Rollback endpoint
- Current-value comparison warning
- Error handling
- Manual QA with test spreadsheets

### Week 6

- Private beta onboarding guide
- Pilot dashboard cleanup
- Invite 2 to 3 testers
- Convert one tester to paid pilot

## 12. Acceptance Criteria

The MVP is valid only when all of these work:

- User can sign up and log in.
- User can connect a Google account in test mode.
- External request can create a pending action.
- ActionGuard reads and stores original Sheet values.
- User can see before-and-after values.
- User can approve the action.
- Approved action updates the Sheet.
- User can restore captured original values.
- Audit history shows each event.
- If the Sheet changed before approval or rollback, the app warns the user.

## 13. First Pilot Test Script

1. Ask tester to create a non-critical Google Sheet.
2. Add 10 sample rows.
3. Submit a proposed update through ActionGuard.
4. Ask tester to review original and proposed values.
5. Ask tester to approve the change.
6. Confirm the Sheet changed.
7. Ask tester to rollback.
8. Confirm original values returned.
9. Ask what felt risky, confusing, or valuable.
10. Ask if they would pay $49/month for this on real workflows.

## 14. Do Not Build Yet

- Gmail sending
- Contact deletion protection
- Full CRM
- Billing dashboard
- Agency multi-client management
- AI risk summaries
- Complex analytics
- Slack notifications
- Mobile app
- Browser extension
- Public marketplace

## 15. First Success Metric

Your first real milestone is not a beautiful dashboard.

It is this:

> A real pilot user protects a real Google Sheets automation, approves a change, and successfully restores the captured values.

After that, measure:

- Number of protected actions
- Number of approvals
- Number of rollbacks
- Time saved after a mistake
- Whether the pilot pays after trial

## 16. Reference Links

- Google OAuth app verification: https://developers.google.com/identity/protocols/oauth2/production-readiness/restricted-scope-verification
- Google Sheets batchUpdate: https://developers.google.com/workspace/sheets/api/reference/rest/v4/spreadsheets/batchUpdate
- Supabase Next.js quickstart: https://supabase.com/docs/guides/auth/quickstarts/nextjs
- Supabase pricing: https://supabase.com/pricing
- Stripe Payment Links: https://docs.stripe.com/payment-links
- MCP authorization specification: https://modelcontextprotocol.io/specification/2025-06-18/basic/authorization
