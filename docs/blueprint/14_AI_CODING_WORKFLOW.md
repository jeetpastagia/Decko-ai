# 14 — AI Coding Workflow for Two Developers

## Repository rules for coding agents

- Read `README.md` and relevant architecture docs before coding.
- Do not change the canonical slide schema without updating validators, fixtures, migrations, and exporters.
- Do not add a dependency without explaining why it is needed.
- Never commit secrets or `.env` files.
- Do not implement fake production functionality. Mark demo/stub behavior clearly.
- Do not execute model-generated HTML or JavaScript.
- Keep PRs small and focused.
- Run typecheck, lint, tests, and build after changes.
- Add tests for bug fixes.
- Do not remove authorization or validation to make tests pass.
- Ask before large architectural changes.

## Example task prompt

“Implement only the slide reorder interaction described in `09_UI_UX_AND_DESIGN_SYSTEM.md`. Read the schema in `04_SLIDE_SCHEMA.md` first. Preserve the existing API and styling conventions. Add tests for reorder boundaries and stable slide IDs. Do not add unrelated features. Run typecheck, lint, and tests, then summarize changed files, limitations, and test results.”

## Suggested PR workflow

1. Create a branch named `feat/short-description`.
2. Implement one focused task.
3. Run checks locally.
4. Review the diff and ask the coding agent to explain non-obvious decisions.
5. Open a PR with acceptance criteria and screenshots if UI changed.
6. Have the other developer review.
7. Merge only after checks pass.
8. Update roadmap and docs.

## Definition of complete
A feature is not complete because the UI looks finished. It must have real behavior, validation, authorization, failure states, tests, and accurate documentation.
