# Deployment (Phase 6)

Frontend on **Vercel**, API on **Render** (a Node host that keeps running, so
blockchain confirmations are not cut off), data on the existing Supabase project.

## 0. Before publishing

- `backend/.env` and `*.crt` are ignored by git. Never commit them.
- This database holds SAMPLE data and test records. For real school use, start a new
  Supabase project without `seed.sql` and get the school's approval first
  (Data Privacy Act of 2012).
- Complete the checklist in [TESTING.md](TESTING.md).

## 1. Put the code on GitHub

Use a **private** repository.

## 2. API on Render

1. https://render.com > **New > Blueprint** > choose the repository (`render.yaml` is read).
2. Enter the values it asks for. Copy each from `backend/.env`:
   `SUPABASE_URL, SUPABASE_SECRET_KEY, DATABASE_URL, RPC_URL, CONTRACT_ADDRESS,
   REGISTRAR_PRIVATE_KEY`.
   - `DATABASE_CA_CERT`: the whole text of `backend/prod-ca.crt`.
   - `CORS_ORIGIN`: the Vercel address from step 3 (put `http://localhost:5500` for now).
3. After it deploys, open `https://YOUR-SERVICE.onrender.com/api/health`: `{"ok":true}`.

## 3. Frontend on Vercel

1. In `frontend/js/config.js` set `productionApi` to
   `https://YOUR-SERVICE.onrender.com/api`, commit and push.
2. https://vercel.com > **Add New > Project** > the repository.
   **Root Directory:** `frontend`. **Framework preset:** Other. No build command.
3. Copy the site address. In Render set `CORS_ORIGIN` to it exactly (no trailing slash).

## 4. Supabase

**Authentication > URL Configuration**: set **Site URL** to the Vercel address. Keep
sign-ups off.

## 5. Test the deployed system

Sign in, record an incident with a photo, wait for **Registered on chain**, verify it.

## Good to know

- Render's free service sleeps when idle; the first request can take about a minute.
  Unsent blockchain registrations are sent when it wakes.
- The server wallet spends test ETH on each record. Refill it from a faucet.
- The contract address stays the same: no need to deploy it again.
