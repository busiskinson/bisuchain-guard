# Testing (Phase 5)

Automated: `npm test` (46 tests, all passing on 2026-12-13). They use the real SQL and
the real contract on a local database and blockchain.

"Live" means checked on the real Supabase project and Sepolia on 2026-12-13.

| Area | Automated | Live |
|---|---|---|
| Sign in | | administrator |
| Role permissions | yes | guard and verifier: **not yet** |
| Unauthorized access | yes | yes: API without sign-in, public key against tables, sign-up off |
| Incident creation and cloud storage of records | yes | yes |
| Photo upload, private storage, signed link | yes | storage yes; **through the web form: not yet** |
| Search and filters | yes | not yet |
| Reports and CSV | yes | not yet; **PDF printing never checked** |
| Blockchain registration and verification | yes | yes |
| Modified record detected | yes | yes |
| Modified or deleted photo detected | yes | not yet |
| Failed transaction and retry | yes | not yet |

## Manual checklist still to run

1. In **User accounts**, add a security guard and a verifier.
2. Guard: only Dashboard, Record incident and Incident history appear. Record an
   incident with a photo. Only their own records are listed.
3. Verifier: only Verification appears. A result shows no student name or ID.
4. Administrator: search and filter history; generate each report type; export CSV;
   **Print / save as PDF**; open Audit logs.
