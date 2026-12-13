# API contract

Implemented in `backend/src/routes/`. `frontend/js/demo-api.js` mimics it for demo mode.
Without blockchain settings `/verify` returns `VERIFICATION_ERROR` and retry returns 503. See BLOCKCHAIN.md.
Also: GET `/health` (no sign-in).

Base URL: `apiBaseUrl` in `frontend/js/config.js`. Auth: `Authorization: Bearer <Supabase access token>`.
Errors: non-2xx with `{ "error": "message safe to show the user" }`.
Paged responses: `{ items, total, page, page_size }`.
Roles: A = admin, G = security guard, V = verifier.

| Method and path | Roles | Notes |
|---|---|---|
| GET `/me` | AGV | `{id, full_name, email, role}`; 403 if inactive |
| GET `/dashboard` | AG | `totals{all,today,week,month}, trend[{date,count}], top_categories[{name,count}], recent[], verification{}, chain{}` |
| GET `/incidents` | AG | query `q, category, from, to, guard, page`; paged |
| POST `/incidents` | AG | multipart: `student_number, student_name, category_id, item_name, item_description, reason, photo?` |
| GET `/incidents/:id` | AG | incident plus `chain{}, photo_url, supersedes, superseded_by, correction_reason, last_verification` |
| POST `/incidents/:id/corrections` | A | as create, plus `correction_reason` |
| POST `/incidents/:id/retry-registration` | A | |
| POST `/verify` | AV | `{incident_reference}` returns `result, computed_hash, chain_hash, transaction_hash, block_number, network_name, checked_at, message, permitted{category, incident_datetime, status}` |
| GET `/blockchain` | AV | paged `{id, incident_reference, registration_status, transaction_hash, block_number, registered_at}` |
| GET `/students/lookup?number=` | AG | `{full_name}` or `{full_name: null}` |
| GET `/students` | A | query `q, page`; paged |
| POST `/students`, PUT `/students/:id` | A | |
| GET `/categories` | AGV | array |
| POST `/categories`, PUT `/categories/:id` | A | `{name?, is_active?}` |
| GET `/guards` | A | `[{id, full_name}]` |
| GET `/reports` | A | query `type=daily\|weekly\|monthly\|student, date, student_number`; returns `{from, to, total, items[], stats[]}` |
| GET `/users`, POST `/users`, PATCH `/users/:id` | A | create: `{full_name, email, role, password}`; patch: `{role?, is_active?}`; not your own account |
| GET `/audit` | A | query `action, page`; paged `{user_name, action, details, created_at}` |
| GET `/settings` | AGV | |
| PUT `/settings` | A | `{school_name, guards_can_view_all, photos_enabled}` |

Incident object: `id, incident_reference, student_number, student_name, category, category_id,
item_name, item_description, reason, incident_datetime, recorded_by, recorded_by_name,
status, chain_status` (names map from the `*_snapshot` columns).
