@AGENTS.md

# ActionGuard Development Rules

## Project scope

Build only the approved Google Sheets MVP.

Do not add Gmail, CRM integrations, subscriptions, AI risk scoring,
agency features, or unrelated functionality.

## Before coding

1. Read all Markdown files in the repository.
2. Explain the task and affected files.
3. Present a short implementation plan.
4. Wait for approval when the change affects architecture,
   authentication, database migrations, encryption, or OAuth.

## Coding rules

- Use TypeScript strict mode.
- Do not use `any` without explaining why.
- Validate all external input with Zod.
- Keep Google tokens server-side.
- Do not log secrets.
- Enforce workspace authorization on every protected operation.
- Use Supabase Row Level Security.
- Do not add dependencies without explaining their purpose.
- Do not change the database schema without approval.
- Do not delete files without approval.
- Do not run destructive commands.
- Add tests for important business logic.

## Working method

- Complete one task at a time.
- Keep changes small.
- Show the changed files after each task.
- Run lint, type checking, and tests before marking a task complete.
- Report failures honestly.
- Do not claim a feature works unless it was tested.

## Git rules

- Do not commit secrets.
- Do not push directly to production.
- Use descriptive commits.
- Stop after each milestone for review.
