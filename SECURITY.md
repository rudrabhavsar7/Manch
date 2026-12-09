# Security

Report security issues privately to the repository owner through GitHub's private vulnerability reporting when available. Do not publish credentials, customer data, or reproduction details in a public issue. If private reporting is unavailable, request a private contact channel without disclosing exploit details.

Authorization must be enforced in database policies or authenticated server operations, not only in UI controls. New migrations need negative multi-user tests. Treat Realtime and WebRTC payloads as untrusted input.

Use synthetic data for tests. Never run seed/reset helpers or security tests against production. Store deployment credentials in scoped GitHub environments; public PR jobs must have read-only permissions and no hosted credentials.

Production deployment remains blocked until the P0 release checklist and staging acceptance are verified. Dependency findings require applicability review and compatible patches; exceptions must have an owner and an expiration date.
