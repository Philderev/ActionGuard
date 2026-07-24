# ActionGuard

Protects Google Sheets automations: an external tool proposes a Sheets
update, ActionGuard snapshots the current values, shows a before/after
preview, requires approval, executes the change, and can roll it back to the
captured original values. See [docs/ActionGuard_Vibe_Coding_Plan.md](docs/ActionGuard_Vibe_Coding_Plan.md)
for the full product spec.

## Setup

### 1. Install dependencies

```bash
npm install
```

### 2. Create a Supabase project

1. Create a project at [supabase.com](https://supabase.com).
2. In the SQL editor, run the migrations in order:
   - `supabase/migrations/0001_init_schema.sql`
   - `supabase/migrations/0002_rls_policies.sql`
3. From Project Settings -> API, grab the project URL, anon key, and
   service role key.

### 3. Create a Google Cloud OAuth app

1. In [Google Cloud Console](https://console.cloud.google.com), enable the
   Google Sheets API.
2. Create an OAuth 2.0 Client ID (Web application).
3. Add `http://localhost:3000/api/google/oauth/callback` as an authorized
   redirect URI (add your production callback URL too once deployed).
4. Grab the client ID and client secret.

### 4. Configure environment variables

```bash
cp .env.example .env.local
```

Fill in the Supabase and Google values from steps 2-3, and generate an
encryption key for stored OAuth tokens:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
```

### 5. Run the app

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

## Scripts

- `npm run dev` - start the dev server
- `npm run build` - production build
- `npm run typecheck` - `tsc --noEmit`
- `npm run test` - run the Vitest suite (mocked Google/Supabase, no live
  credentials needed)
- `npm run lint` - ESLint

## Project structure

- `app/` - pages and API routes (App Router)
- `components/` - UI components
- `lib/` - encryption, Google Sheets service, risk rules, Supabase clients,
  auth, audit, validators
- `supabase/migrations/` - database schema and RLS policies
- `tests/` - Vitest test suite
