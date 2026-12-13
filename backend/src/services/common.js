'use strict';

const PAGE_SIZE = 10;

const audit = (q, userId, action, details, incidentId = null) => q(
  'insert into public.audit_logs (user_id, action, incident_id, details) values ($1, $2, $3, $4)',
  [userId, action, incidentId, JSON.stringify(details)]);

// School policy from app_settings as a plain object.
async function loadSettings(q) {
  const rows = await q('select key, value from public.app_settings');
  return Object.fromEntries(rows.map((r) => [r.key, r.value]));
}

// Rows carry a "total" window count; this removes it and builds the response.
function paged(rows, page) {
  const total = rows[0]?.total ?? 0;
  return { items: rows.map(({ total: ignored, ...row }) => row), total, page, page_size: PAGE_SIZE };
}

// Treat what the user typed as plain text inside LIKE.
const likePattern = (value) => `%${value.replace(/[\\%_]/g, '\\$&')}%`;

module.exports = { PAGE_SIZE, audit, loadSettings, paged, likePattern };
