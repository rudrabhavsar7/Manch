# Dependency review — 2026-12-10

The P0 branch updates Next.js/ESLint to 15.5.29 and Zod to 4.6.6, moves Playwright MCP to development dependencies, and pins compatible patched transitive PostCSS, Browserslist, source-map-js, and Zod resolutions. The application remains on Next.js 15; no framework-major migration is included.

After these changes, `pnpm audit --prod --json` reports **zero high/critical and five moderate advisories**. The CI gate fails on high/critical findings. This is a dependency scan, not a claim that every listed package is reachable by an attacker.

## Remaining moderate findings

Owner: repository maintainer. Review deadline: **2027-01-09**, or before adding code that exposes user-selected filesystem glob patterns, whichever comes first.

| Package | Version observed | Advisory |
|---|---|---|
| minimatch | 10.2.6 | [Globparts amplification](https://github.com/advisories/GHSA-g3hv-75wg-m249) |
| minimatch | 10.2.6 | [Escape output matching](https://github.com/advisories/GHSA-c859-jr93-m5j4) |
| glob | 13.0.6 | [Cancellation after timeout](https://github.com/advisories/GHSA-3g3m-2fjr-6pw4) |
| glob | 13.0.6 | [Ignore brace expansion](https://github.com/advisories/GHSA-qxr8-q827-836c) |
| glob | 13.0.6 | [Ignore patterns with braces in root](https://github.com/advisories/GHSA-c6wh-w8c3-cv3g) |

These are transitive filesystem-pattern utilities. No application endpoint accepting arbitrary filesystem glob patterns was found in this audit. Avoid a forced transitive major replacement merely to hide the count; update through compatible upstream releases or a separately tested migration. Recheck current dependency paths and applicability at the review deadline. Do not add these advisories to a permanent ignore list.

The prior critical Next.js image advisory had a local `sharp 0.35.5` workaround. The framework patch now removes that advisory from the current scan; deployed production artifacts remain outside this branch's verification scope.
