// DEVELOPMENT DEMO ONLY. All people and incidents below are invented SAMPLE
// data held in memory; reloading the page resets it. There is deliberately no
// pretend blockchain: records stay "not yet registered" and verification
// reports that it cannot run.
import { dayKey } from './lib/format.js';
import { demoRole } from './session.js';

const DAY = 86400000;
const id = () => crypto.randomUUID();
const fail = (message, status = 400) => { throw Object.assign(new Error(message), { status }); };

const categories = ['Bladed or Pointed Objects', 'Tobacco and Vaping Products', 'Alcoholic Beverages',
  'Gambling Materials', 'Other'].map((name) => ({ id: id(), name, description: 'SAMPLE', is_active: true }));

const students = ['One', 'Two', 'Three', 'Four', 'Five'].map((n, i) => ({
  id: id(), student_number: `SAMPLE-000${i + 1}`, full_name: `Sample Student ${n}`,
  course: 'Sample Program', year_level: (i % 4) + 1, section: 'A',
}));

const users = [
  { id: 'demo-admin', full_name: 'Sample Administrator', email: 'admin@example.test', role: 'admin', is_active: true },
  { id: 'demo-guard', full_name: 'Sample Guard A', email: 'guard.a@example.test', role: 'security_guard', is_active: true },
  { id: 'demo-guard-b', full_name: 'Sample Guard B', email: 'guard.b@example.test', role: 'security_guard', is_active: true },
  { id: 'demo-verifier', full_name: 'Sample Verifier', email: 'verifier@example.test', role: 'verifier', is_active: true },
];

const settings = { school_name: 'Bohol Island State University', guards_can_view_all: false, photos_enabled: true };
const audit = [];
const incidents = [];

const reference = () => `BCG-${dayKey().slice(0, 4)}-${id().replaceAll('-', '').slice(0, 12).toUpperCase()}`;
const log = (user, action, details) => audit.unshift({
  id: audit.length + 1, user_name: user.full_name, action, details, created_at: new Date().toISOString(),
});

const ITEMS = ['Pocket knife', 'Vape device', 'Bottled drink', 'Playing cards', 'Lighter'];
for (let i = 0; i < 23; i += 1) {
  const student = students[i % students.length];
  const guard = users[1 + (i % 3 === 0 ? 1 : 0)];
  const kind = [1, 0, 1, 3, 1, 4, 2][i % 7];
  incidents.push({
    id: id(), incident_reference: reference(),
    student_number: student.student_number, student_name: student.full_name,
    category: categories[kind].name, category_id: categories[kind].id, item_name: ITEMS[kind],
    item_description: 'SAMPLE item description.', reason: 'SAMPLE reason for confiscation.',
    incident_datetime: new Date(Date.now() - i * 0.6 * DAY - 3600000).toISOString(),
    recorded_by: guard.id, recorded_by_name: guard.full_name,
    status: 'finalized', chain_status: 'pending', photo_url: null,
    supersedes: null, superseded_by: null, correction_reason: null,
  });
}

function me() {
  const role = demoRole();
  return users.find((u) => u.role === role) || fail('Please sign in.', 401);
}
const allow = (user, ...roles) => roles.includes(user.role) || fail('You do not have permission.', 403);

function visible(user) {
  allow(user, 'admin', 'security_guard');
  return incidents.filter((r) => user.role === 'admin' || settings.guards_can_view_all || r.recorded_by === user.id);
}

function paginate(rows, query) {
  const page = Number(query.page) || 1;
  return { items: rows.slice((page - 1) * 10, page * 10), total: rows.length, page, page_size: 10 };
}

function stats(rows) {
  const counts = {};
  for (const r of rows) counts[r.category] = (counts[r.category] || 0) + 1;
  return Object.entries(counts).map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count);
}

const between = (rows, from, to) => rows.filter((r) => {
  const day = dayKey(r.incident_datetime);
  return (!from || day >= from) && (!to || day <= to);
});

// Calendar range (Monday-based week) containing `date`, as YYYY-MM-DD.
function range(type, date) {
  const d = new Date(`${date}T00:00:00Z`);
  const iso = (x) => x.toISOString().slice(0, 10);
  if (type === 'daily') return [date, date];
  if (type === 'weekly') {
    const monday = new Date(d.getTime() - ((d.getUTCDay() + 6) % 7) * DAY);
    return [iso(monday), iso(new Date(monday.getTime() + 6 * DAY))];
  }
  return [`${date.slice(0, 7)}-01`, iso(new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)))];
}

function create(user, form, original) {
  const data = Object.fromEntries(form);
  const category = categories.find((c) => c.id === data.category_id && c.is_active) || fail('Choose a category.');
  const known = students.find((s) => s.student_number === data.student_number);
  if (known && known.full_name.toLowerCase() !== data.student_name.toLowerCase()) {
    fail('The name does not match the registered student number.');
  }
  if (!known) students.push({ id: id(), student_number: data.student_number, full_name: data.student_name });
  const record = {
    id: id(), incident_reference: reference(),
    student_number: data.student_number, student_name: known?.full_name || data.student_name,
    category: category.name, category_id: category.id, item_name: data.item_name,
    item_description: data.item_description, reason: data.reason,
    incident_datetime: new Date().toISOString(),
    recorded_by: user.id, recorded_by_name: user.full_name,
    status: 'finalized', chain_status: 'pending',
    photo_url: data.photo?.size ? URL.createObjectURL(data.photo) : null,
    supersedes: original ? { id: original.id, incident_reference: original.incident_reference } : null,
    superseded_by: null, correction_reason: original ? data.correction_reason : null,
  };
  if (original) {
    original.status = 'superseded';
    original.superseded_by = { id: record.id, incident_reference: record.incident_reference };
  }
  incidents.unshift(record);
  log(user, original ? 'INCIDENT_CORRECTED' : 'INCIDENT_CREATED', record.incident_reference);
  return record;
}

function handle(method, path, query, body) {
  const user = me();
  const [, root, key, action] = path.split('/');
  const found = (list) => list.find((x) => x.id === key) || fail('Not found.', 404);

  if (root === 'me') return user;

  if (root === 'dashboard') {
    const rows = visible(user).filter((r) => r.status === 'finalized');
    const today = dayKey();
    const days = Array.from({ length: 14 }, (_, i) => dayKey(Date.now() - (13 - i) * DAY));
    return {
      totals: {
        all: rows.length,
        today: between(rows, today, today).length,
        week: between(rows, ...range('weekly', today)).length,
        month: between(rows, ...range('monthly', today)).length,
      },
      trend: days.map((date) => ({ date, count: between(rows, date, date).length })),
      top_categories: stats(rows).slice(0, 5),
      recent: rows.slice(0, 5),
      verification: { VERIFIED: 0, INTEGRITY_MISMATCH: 0, NOT_REGISTERED: 0, VERIFICATION_ERROR: 0 },
      chain: { confirmed: 0, submitted: 0, pending: rows.length, failed: 0 },
    };
  }

  if (root === 'incidents') {
    if (method === 'POST' && !key) {
      allow(user, 'admin', 'security_guard');
      return create(user, body);
    }
    if (!key) {
      const q = (query.q || '').toLowerCase();
      const rows = between(visible(user), query.from, query.to).filter((r) =>
        (!q || `${r.student_name} ${r.student_number} ${r.incident_reference}`.toLowerCase().includes(q))
        && (!query.category || r.category_id === query.category)
        && (!query.guard || r.recorded_by === query.guard));
      return paginate(rows, query);
    }
    const record = found(visible(user));
    if (action === 'corrections') {
      allow(user, 'admin');
      if (record.status !== 'finalized') fail('This record was already corrected.');
      return create(user, body, record);
    }
    if (action === 'retry-registration') fail('Demo mode: no blockchain is connected.');
    return { ...record, chain: { registration_status: record.chain_status }, last_verification: null };
  }

  if (root === 'verify') {
    allow(user, 'admin', 'verifier');
    const record = incidents.find((r) => r.incident_reference === body.incident_reference);
    return {
      result: 'VERIFICATION_ERROR',
      incident_reference: body.incident_reference,
      message: record
        ? 'Demo mode: no blockchain is connected, so this record cannot be verified.'
        : 'No record has this reference ID.',
      checked_at: new Date().toISOString(),
      permitted: record && { category: record.category, incident_datetime: record.incident_datetime, status: record.status },
    };
  }

  if (root === 'blockchain') {
    allow(user, 'admin', 'verifier');
    return paginate(incidents.map((r) => ({
      id: r.id, incident_reference: r.incident_reference, registration_status: r.chain_status,
    })), query);
  }

  if (root === 'students') {
    allow(user, 'admin', 'security_guard');
    if (key === 'lookup') {
      const s = students.find((x) => x.student_number === query.number);
      return { full_name: s?.full_name || null };
    }
    if (method === 'GET') {
      allow(user, 'admin');
      const q = (query.q || '').toLowerCase();
      return paginate(students.filter((s) => `${s.full_name} ${s.student_number}`.toLowerCase().includes(q)), query);
    }
    allow(user, 'admin');
    if (students.some((s) => s.student_number === body.student_number && s.id !== key)) fail('That student number already exists.');
    if (method === 'PUT') Object.assign(found(students), body);
    else students.push({ id: id(), ...body });
    log(user, method === 'PUT' ? 'STUDENT_UPDATED' : 'STUDENT_CREATED', body.student_number);
    return { ok: true };
  }

  if (root === 'categories') {
    if (method === 'GET') return categories;
    allow(user, 'admin');
    if (categories.some((c) => c.name.toLowerCase() === body.name?.toLowerCase() && c.id !== key)) fail('That category already exists.');
    if (method === 'PUT') Object.assign(found(categories), body);
    else categories.push({ id: id(), is_active: true, ...body });
    log(user, 'CATEGORY_SAVED', body.name || found(categories).name);
    return { ok: true };
  }

  if (root === 'guards') {
    allow(user, 'admin');
    return users.filter((u) => u.role === 'security_guard').map(({ id: uid, full_name }) => ({ id: uid, full_name }));
  }

  if (root === 'reports') {
    allow(user, 'admin');
    let rows;
    let from;
    let to;
    if (query.type === 'student') {
      rows = incidents.filter((r) => r.student_number === query.student_number);
    } else {
      [from, to] = range(query.type, query.date);
      rows = between(incidents, from, to);
    }
    rows = rows.filter((r) => r.status === 'finalized');
    log(user, 'REPORT_GENERATED', query.type);
    return { from, to, items: rows, total: rows.length, stats: stats(rows) };
  }

  if (root === 'users') {
    allow(user, 'admin');
    if (method === 'GET') return users;
    if (method === 'POST') {
      if (users.some((u) => u.email === body.email)) fail('That email already has an account.');
      const { password, ...account } = body;
      users.push({ id: id(), is_active: true, ...account });
    } else {
      if (key === user.id) fail('You cannot change your own role or status.');
      Object.assign(found(users), body);
    }
    log(user, 'USER_SAVED', body.email || found(users).email);
    return { ok: true };
  }

  if (root === 'audit') {
    allow(user, 'admin');
    return paginate(audit.filter((a) => !query.action || a.action === query.action), query);
  }

  if (root === 'settings') {
    if (method === 'GET') return settings;
    allow(user, 'admin');
    Object.assign(settings, body);
    log(user, 'SETTINGS_UPDATED', 'System settings');
    return settings;
  }

  return fail('Not found.', 404);
}

export async function demoRequest(method, path, query, body) {
  return structuredClone(handle(method, path, query, body));
}
