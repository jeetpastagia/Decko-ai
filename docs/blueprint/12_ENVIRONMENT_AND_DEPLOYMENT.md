# 12 — Environment and Deployment

## Environment separation

- Local development
- Preview/staging
- Production

Use separate database projects/credentials for staging and production when feasible. Never commit `.env` files.

## Example variables

```dotenv
# Server-only AI provider key
AI_PROVIDER=
GOOGLE_GENERATIVE_AI_API_KEY=
OPENROUTER_API_KEY=

# Supabase public project config
NEXT_PUBLIC_SUPABASE_URL=
NEXT_PUBLIC_SUPABASE_ANON_KEY=

# Server-only secret
SUPABASE_SERVICE_ROLE_KEY=

# Optional external search adapter
WEB_SEARCH_PROVIDER=
WEB_SEARCH_API_KEY=

# Observability
SENTRY_DSN=
```

Only expose values prefixed `NEXT_PUBLIC_` if they are intended to be public. Do not expose provider or service-role keys.

## CI checks

- Install dependencies from lockfile
- Typecheck
- Lint
- Unit tests
- Build
- Dependency and secret scan
- Optional preview deployment
- E2E smoke test against preview

## Deployment notes

- Deploy the Next.js web app on Vercel or a comparable platform.
- Use Supabase for database/auth/storage if its current plan fits the project.
- Long-running file parsing and exports may need a separate worker host.
- Configure logs, alerts, backup policy, retention, and incident contacts before public launch.
- Confirm platform plan limits, acceptable-use terms, and free-tier eligibility before depending on them.
