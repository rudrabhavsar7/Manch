## Change

Describe the problem and resulting behavior.

## Verification

- [ ] Typecheck, lint, relevant tests, and production build pass.
- [ ] Database changes include authorization tests and a new migration.
- [ ] Staging uses isolated synthetic data; production has not been modified.

## Release impact

Record migration compatibility, rollback steps, and any required configuration.

Release PRs into `main` must link the tested staging deployment and source tree. Production promotion remains disabled until P0 acceptance is complete.
