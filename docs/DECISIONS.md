# Decisions

What Neo decided or approved, newest first. Entries come from his own words or from pull requests he merged. Dates are Port Moresby time. Coding rules are in `AGENTS.md`, not here. This repo is public, so leave out client matters, prices, contact details, other people's names and anything about security.

- **2026-12-20: Stay on the free Firebase Spark plan. The access rules are enforced in `firestore.rules`, and Cloud Functions stay undeployed.** Why: no billing. Source: `SPECS.md`, `TODO.md`, PR #6.
- **2026-12-20: The December update covers privacy and access rules, tests and checks, dependency upgrades, and a small admin view for moderation. It is not a redesign.** Source: `SPECS.md`, PR #6.
- **2026-08-09: The design shows decay: people see messages running out, instead of only reading about it.** Source: PR #5.
- **2026-07-20: A push to `master` publishes the live site.** Why: merged changes were not reaching it. Source: PR #2.
- **2026-07-13: Handles change on every new session, and messages last 30 minutes.** Source: PR #1.
