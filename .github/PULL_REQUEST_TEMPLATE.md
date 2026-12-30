## Summary

<!-- Briefly describe what this PR changes and why. -->

## Related Issue

<!-- e.g., Closes #12 -->

## Type of Change

- [ ] Bug fix
- [ ] New feature
- [ ] Security hardening
- [ ] Documentation update
- [ ] Tests / refactoring

## Verification

- [ ] `npm run lint` passes
- [ ] `npx --yes tsx --test src/shared/engines/engines.test.ts server/api.test.ts` passes
- [ ] `npm run build` succeeds
- [ ] Screenshots attached (for UI changes, using synthetic data only)

## Safety & Security Check

- [ ] No secrets, `.env` files, or real AWS credentials committed
- [ ] No `localStorage`/`sessionStorage` used for auth tokens
- [ ] No unapproved live AWS mutations or privileged honey identities introduced
- [ ] Docs updated if routes, env vars, or workflows changed
