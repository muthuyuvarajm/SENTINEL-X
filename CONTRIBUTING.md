# Contributing to Sentinel X

Thank you for contributing to **Sentinel X — Identity-Aware Autonomous Cloud Threat Detection & Investigation**. This guide keeps contributions safe, reviewable, and consistent with our security-first design.

---

## 1. Local Development Setup

```bash
git clone <your-repository-url> sentinel-x
cd sentinel-x
npm install
npm run dev
```

For full prerequisites, environment variables, and troubleshooting, see [`docs/SETUP.md`](./docs/SETUP.md).

---

## 2. Branch Naming Conventions

Create a focused branch from `main` using one of these prefixes:

| Prefix | Use Case | Example |
| --- | --- | --- |
| `feat/` | New capability or UI workflow | `feat/attack-graph-export` |
| `fix/` | Bug fix or regression patch | `fix/drift-whitespace-dedup` |
| `docs/` | Documentation updates | `docs/update-api-reference` |
| `sec/` | Security hardening | `sec/rate-limit-headers` |
| `test/` | Unit or integration tests | `test/honey-collision-cases` |
| `chore/` | Tooling or maintenance | `chore/sync-gitignore` |

---

## 3. Commit Message Conventions

Use clear, imperative **Conventional Commits**:

```text
<type>(<optional scope>): <concise summary>
```

Examples:
- `feat(graph): add node search chips to explorer`
- `fix(drift): normalize wildcard IAM permissions before diffing`
- `docs(readme): add verified local lab screenshots`
- `test(api): verify 409 conflict on duplicate response approval`

---

## 4. Coding & Safety Standards

- **TypeScript strictness:** Keep shared engine modules pure and free of Node/DOM side effects under `src/shared/engines/`.
- **Styling:** Use Tailwind CSS v4 utilities and semantic `--sx-*` theme tokens so both **Dark Obsidian** and **Light Slate** themes remain readable.
- **Validation:** Validate all new backend request bodies with Zod schemas in `server.ts`.
- **Secrets & tokens:** Never commit `.env` files, real API keys, or AWS credentials. Keep session tokens in memory only—never in `localStorage`/`sessionStorage`.
- **Synthetic safety:** Never grant real IAM permissions to honey identities or add unapproved live cloud mutations.

---

## 5. Testing Expectations

Before opening a pull request, run:

```bash
# Type check
npm run lint

# Detection engine unit tests + API integration & regression tests
npx --yes tsx --test src/shared/engines/engines.test.ts server/api.test.ts

# Production frontend build
npm run build
```

Add regression tests whenever you fix a bug in `src/shared/engines/` or `server.ts`.

---

## 6. Pull Request Checklist

- Keep PRs scoped to a single concern with a clear description of **what** changed and **why**.
- Include screenshots when modifying UI layout or workflows (capture synthetic lab data only).
- Ensure `npm run lint`, all automated tests, and `npm run build` pass.
- Update relevant documentation (`README.md`, `docs/API.md`, `docs/architecture.md`, `docs/SETUP.md`) when behavior or API contracts change.
- Never claim live AWS integrations or tests that were not executed.

---

## 7. Security Reporting & Responsible Disclosure

Please **do not** report security vulnerabilities through public GitHub issues. Follow the private reporting process in [`docs/SECURITY.md`](./docs/SECURITY.md#3-reporting-a-security-vulnerability) and use only synthetic data in proof-of-concept reports.
