# Decko AI — Complete Architecture Blueprint

Version: 1.0  
Status: Architecture plan for the full product, not a claim that all features are implemented.

Decko AI is a web-based AI presentation platform for students, educators, businesses, professionals, and creators. It turns prompts, documents, research, and datasets into beautiful, editable presentations with speaker notes, citations, and export options.

## Architecture principles

1. **One canonical presentation document:** the editor, preview, AI editing tools, and exporters consume the same versioned slide schema.
2. **AI proposes; application validates:** model output is schema-validated and normalized. Never execute model-generated HTML, JavaScript, or arbitrary code.
3. **Progressive delivery:** launch a reliable core before collaboration, video, analytics, or enterprise features.
4. **Provider independence:** AI providers are behind adapters with capability checks, quotas, retries, and fallback rules.
5. **Secure by default:** server-only secrets, per-user access control, private file storage, upload limits, rate limits, audit events for sensitive actions.
6. **Export quality is a core feature:** PPTX output should contain editable native elements wherever possible.
7. **Free-first, not unlimited-free:** usage limits and cost controls exist before public launch.
8. **Observable and testable:** generation/export jobs have status, structured errors, logs, metrics, and reproducible test fixtures.

## Recommended initial stack

- Web app: Next.js + React + TypeScript
- UI: Tailwind CSS + shadcn/ui + Lucide
- Forms and validation: React Hook Form + Zod
- AI: Vercel AI SDK or provider SDKs behind a Decko-owned adapter interface
- Database/auth/storage: Supabase (PostgreSQL, Auth, Storage, Row Level Security)
- Slide schema: versioned TypeScript types + Zod validators
- Editor: React DOM/SVG canvas; percentage-based canonical coordinates
- PowerPoint: PptxGenJS
- PDF: server-side renderer selected after export fidelity tests
- Charts: Recharts in web preview; native PowerPoint charts where practical
- Tests: Vitest + Playwright
- Hosting: Vercel for web/API; a worker/queue service may be needed for long-running exports/jobs
- Source control/CI: GitHub + automated checks

Provider quotas, product plans, model capabilities, and service pricing change. Re-check terms before production.

## Delivery stages

1. Foundation and visual shell
2. Canonical slide schema and editable canvas
3. AI outline and slide generation
4. PPTX/PDF export and fidelity checks
5. Authentication, cloud saving, and project library
6. Document import and research/citations
7. AI editing, quality assurance, charts/diagrams
8. Collaboration, brand kits, rehearsal, narration, analytics, billing
9. Production hardening, monitoring, backups, privacy, accessibility

See the other documents in this package for details.
