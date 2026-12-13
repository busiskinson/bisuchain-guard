# BISU Chain-Guard: Architecture

The problems this addresses (manual recording, slow retrieval, hard reporting, no
tamper-evident trail) are the project's **proposed objectives**, not confirmed findings.

## 1. Components

```
Browser (HTML/CSS/JS, Vercel)
   |  login only                     | every data request (Bearer token)
   v                                 v
Supabase Auth                Express API (Node host)
                               |                     |
                               v                     v
                 Supabase Postgres + Storage   Sepolia smart contract
                 (the records)                 (reference ID + SHA-256 only)
```

- **Cloud computing (Supabase):** accounts, records, photos, audit trail.
- **Blockchain (Solidity + ethers.js):** an independent, append-only copy of each
  record's fingerprint.
- **Together:** verification reloads the record from the cloud database, recomputes
  its hash and compares it with the hash read from the contract. Changing the
  database (even by its owner) cannot change the chain.

Limit: a match proves the data is the same as what was registered. It does **not**
prove the incident actually happened as described.

## 2. Security model

| Layer | Rule |
|---|---|
| Frontend | Holds only the Supabase URL and publishable key. |
| API | Verifies the token, checks role and `is_active`, validates input, rate limits. |
| Database | RLS: signed-in users can only read what their role allows. No direct writes. |
| API database login | `chain_guard_api` owns nothing, so it cannot disable triggers. Per request it becomes `authenticated` (reads, RLS applies) or `service_role` (writes). |
| Database | Triggers block editing or deleting finalized records and audit logs. |
| Storage | Private bucket; photos served through short-lived signed links. |
| Keys | Secret key and wallet private key exist only in backend environment variables. |

### Role permissions

| Action | Guard | Admin | Verifier |
|---|---|---|---|
| Record an incident | yes | yes | no |
| View records | own (all if setting on) | all | limited fields, by reference ID |
| Manage students, categories, users | no | yes | no |
| Correct a record | no | yes | no |
| Reports and export | no | yes | no |
| Verify integrity | no | yes | yes |
| Audit logs, settings | no | yes | no |

Every page in the spec is covered by these rows. There is no public verification page.

## 3. Record hash (version `bcg-v1`)

SHA-256 of the UTF-8 JSON `["bcg-v1", [[field, value], ...]]`, fields in this order:

`incident_reference, student_number_snapshot, student_name_snapshot,
category_snapshot, item_name_snapshot, item_description, reason,
incident_datetime (ISO-8601 UTC, ms), recorded_by, photo_sha256 (or null), hash_salt`

Code: `backend/src/lib/record-hash.js`.

- **Snapshots** keep later edits to a student or item from breaking old hashes.
- **Excluded:** status, course, year level, section (they may change).
- **`hash_salt`** is private and random, so the public hash cannot be guessed from
  likely names and reasons.
- **`photo_sha256`** ties the photo to the record. Verification also re-hashes the
  stored photo file (Phase 4).

## 4. Corrections

A finalized record is never edited. An admin creates a **new** record that points to
the old one (`supersedes_id`) with a reason. The old one becomes `superseded`; both
stay readable and registered on chain. An audit entry is written.

## 5. Registration and verification

1. `create_incident()` saves record, `pending` chain row and audit entry together.
2. API reads the row back, hashes it, sends the transaction, stores the tx hash
   (`submitted`), then block number (`confirmed`).
3. On failure the row is `failed` and an admin can retry. The record is never lost.
4. Verify: **VERIFIED**, **INTEGRITY_MISMATCH**, **NOT_REGISTERED** (chain has no
   entry) or **VERIFICATION_ERROR** (network or data could not be read).

The contract (Phase 4) accepts registrations only from the authorized backend wallet
and rejects a reference ID that is already registered.

## 6. Folder structure

`(planned)` folders are created in their phase.

```
bisuchain-guard/
  backend/
    src/lib/record-hash.js
    src/{app,server,db,config,supabase}.js
    src/{middleware,routes,services}/
    test-support/
    test/
    .env.example
  frontend/
    index.html  css/app.css  test/
    js/{main,api,demo-api,session,config}.js
    js/lib/  (reusable components)   js/pages/
  contracts/IncidentRegistry.sol
  supabase/migrations/  supabase/seed.sql
  docs/ARCHITECTURE.md
  README.md
```

## 7. Tables

`profiles, students, item_categories, prohibited_items, confiscation_records,
blockchain_records, verification_logs, audit_logs, app_settings`

Additions to the suggested list: `item_categories` (admins manage categories),
`verification_logs` (dashboard verification statistics), `app_settings` (policy).

## 8. Policy questions to confirm with the school

- May guards see all incidents, or only their own? (default: own)
- Are photos allowed? (default: yes)
- Official list of prohibited item categories (current seed is SAMPLE).
- How long records and photos are kept, under the Data Privacy Act of 2012 (RA 10173).
