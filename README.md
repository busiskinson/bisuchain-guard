# BISU Chain-Guard

Blockchain-based prohibited items confiscation recording and monitoring system
(Supabase + Express + Solidity). See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Status

| Phase | State |
|---|---|
| 1. Planning, database, hash rules | done |
| 2. Frontend | done |
| 3. Cloud integration (API, auth, storage) | done, connected to a Supabase project; photo upload not yet tried there ([API](docs/API.md)) |
| 4. Blockchain | deployed to Sepolia at `0xFa126aef4A799665BcBBabeCF594B1E3f7A93c0F` ([guide](docs/BLOCKCHAIN.md)) |
| 5. Testing | 46 automated tests and live checks; some manual checks left ([results](docs/TESTING.md)) |
| 6. Deployment | prepared, not yet deployed ([guide](docs/DEPLOYMENT.md)) |

## Run the frontend (demo mode)

```powershell
npm run frontend
```

Open http://localhost:5500 and pick a role. While `frontend/js/config.js` has no
Supabase URL, a localhost visit shows clearly labelled SAMPLE data held in memory:
reloading resets it, and no blockchain is connected. A deployed site never enters
demo mode.

PDF export is the report page's **Print / save as PDF** button.

## Run the tests

Needs Node.js 20 or newer.

```powershell
npm --prefix backend install
```

```powershell
npm --prefix backend test
```

## Set up Supabase

1. Create a project at https://supabase.com.
2. Open **SQL Editor** and run these files one at a time, in order, each once:
   1. `supabase/migrations/001_schema.sql`
   2. `supabase/migrations/002_functions_triggers.sql`
   3. `supabase/migrations/003_security_storage.sql`
   4. `supabase/migrations/004_api_role.sql`
   5. `supabase/seed.sql` (development only: SAMPLE data)
3. In SQL Editor, give the API's database login a long random password of your own.
   Use only letters and numbers, so it needs no escaping in a connection address:

   ```sql
   alter role chain_guard_api with login password 'CHOOSE-A-LONG-PASSWORD';
   ```

4. **Authentication > Sign In / Providers**: turn off "Allow new users to sign up".
5. **Authentication > Users > Add user**: create your administrator account.
6. In SQL Editor, activate it (use that account's email):

   ```sql
   update public.profiles set role = 'admin', is_active = true
   where email = 'YOUR-ADMIN-EMAIL';
   ```

## Run the API with Supabase

1. Copy `backend/.env.example` to `backend/.env` and fill it in. The file says where
   each value comes from. Never share or commit it.
2. Download the database certificate into `backend/prod-ca.crt`.
3. Check the connection, then start the API:

   ```powershell
   npm --prefix backend run check
   ```

   ```powershell
   npm --prefix backend start
   ```

4. In `frontend/js/config.js` set `supabaseUrl` and `supabasePublishableKey` (the
   **publishable** key, never the secret one). This turns demo mode off.
5. In a second terminal run `npm run frontend`, open http://localhost:5500 and sign in.

## Demonstrating tamper detection (Phase 4)

The database blocks edits to finalized records, so to simulate an attacker you must
act as the database owner on a **test** project:

```sql
alter table public.confiscation_records disable trigger protect_record;
update public.confiscation_records set reason = 'tampered'
where incident_reference = 'BCG-XXXX-XXXXXXXXXXXX';
alter table public.confiscation_records enable trigger protect_record;
```

Verifying that record should then report INTEGRITY MISMATCH.
