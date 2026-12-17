# 03 — Suggested Repository Structure

```text
decko-ai/
├── public/
│   ├── brand/
│   ├── templates/
│   └── icons/
├── src/
│   ├── app/
│   │   ├── (marketing)/
│   │   ├── (auth)/
│   │   ├── dashboard/
│   │   ├── create/
│   │   ├── editor/[presentationId]/
│   │   ├── present/[presentationId]/
│   │   ├── settings/
│   │   └── api/
│   │       ├── presentations/
│   │       ├── generations/
│   │       ├── slides/
│   │       ├── assets/
│   │       ├── exports/
│   │       └── webhooks/
│   ├── components/
│   │   ├── app-shell/
│   │   ├── dashboard/
│   │   ├── create-flow/
│   │   ├── editor/
│   │   ├── slides/
│   │   ├── themes/
│   │   ├── export/
│   │   └── ui/
│   ├── features/
│   │   ├── presentations/
│   │   ├── generation/
│   │   ├── editing/
│   │   ├── research/
│   │   ├── assets/
│   │   ├── exports/
│   │   └── billing/
│   ├── lib/
│   │   ├── ai/
│   │   │   ├── providers/
│   │   │   ├── prompts/
│   │   │   ├── schemas/
│   │   │   └── orchestrator.ts
│   │   ├── auth/
│   │   ├── db/
│   │   ├── storage/
│   │   ├── rate-limit/
│   │   ├── observability/
│   │   └── config/
│   ├── slide-engine/
│   │   ├── schema/
│   │   ├── renderer/
│   │   ├── layouts/
│   │   ├── themes/
│   │   ├── validation/
│   │   └── exporters/
│   │       ├── pptx/
│   │       └── pdf/
│   └── types/
├── supabase/
│   ├── migrations/
│   ├── seed.sql
│   └── config.toml
├── tests/
│   ├── unit/
│   ├── integration/
│   ├── e2e/
│   ├── fixtures/
│   └── export-golden/
├── docs/
├── scripts/
├── .env.example
├── package.json
└── README.md
```

## Boundary rules

- `components/` contains UI, not provider business logic.
- `features/` owns user workflows and domain operations.
- `lib/ai/` is the only layer that directly talks to model providers.
- `slide-engine/schema/` owns the canonical presentation types and validators.
- `slide-engine/exporters/` translates the canonical schema into output formats.
- API routes call feature services; they should not contain the whole workflow.
- Database access is centralized in `lib/db/` and must enforce ownership.
