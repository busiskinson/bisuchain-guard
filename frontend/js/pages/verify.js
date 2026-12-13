import { api } from '../api.js';
import { h } from '../lib/dom.js';
import { formatDateTime } from '../lib/format.js';
import { badge, button, card, field, pageHead, pager, table, validate } from '../lib/ui.js';

const RESULTS = {
  VERIFIED: ['ok', 'Verified', 'The current record matches its registered blockchain hash.'],
  INTEGRITY_MISMATCH: ['bad', 'Integrity mismatch', 'The record has changed since it was registered. Report this to an administrator.'],
  NOT_REGISTERED: ['warn', 'Not registered', 'No corresponding blockchain record exists.'],
  VERIFICATION_ERROR: ['', 'Verification error', 'The verification process could not be completed.'],
};

function resultCard(r) {
  const [kind, title, explanation] = RESULTS[r.result] || RESULTS.VERIFICATION_ERROR;
  const rows = [
    ['Reference ID', r.incident_reference],
    ['Checked', formatDateTime(r.checked_at)],
    ['Recalculated hash', r.computed_hash && h('span', { class: 'mono' }, r.computed_hash)],
    ['Blockchain hash', r.chain_hash && h('span', { class: 'mono' }, r.chain_hash)],
    ['Transaction', r.transaction_hash && h('span', { class: 'mono' }, r.transaction_hash)],
    ['Block', r.block_number],
    ['Network', r.network_name],
    ['Category', r.permitted?.category],
    ['Incident date', r.permitted && formatDateTime(r.permitted.incident_datetime)],
    ['Record status', r.permitted && badge(r.permitted.status)],
  ].filter(([, v]) => v);
  return h('section', { class: `card result ${kind}` },
    h('h2', {}, title), h('p', {}, explanation), r.message && h('p', {}, r.message),
    h('dl', { class: 'details' }, rows.map(([k, v]) => [h('dt', {}, k), h('dd', {}, v)])),
    h('p', { class: 'muted small' },
      'A match shows the data is the same as what was registered. It does not prove the incident happened as described.'));
}

export default async function verify({ user, query, go }) {
  const transactions = await api.get('/blockchain', { page: query.page });
  const reference = h('input', {
    required: true, value: query.ref || '', placeholder: 'BCG-2026-XXXXXXXXXXXX',
    pattern: '\\s*[Bb][Cc][Gg]-[0-9]{4}-[0-9A-Fa-f]{12}\\s*', title: 'Format: BCG-2026-XXXXXXXXXXXX',
  });
  const output = h('div', { 'aria-live': 'polite' });
  const submit = button('Verify', { type: 'submit' }, 'link');
  const form = h('form', {
    class: 'card', novalidate: true,
    onSubmit: async (event) => {
      event.preventDefault();
      if (!validate(form)) return;
      submit.disabled = true;
      output.replaceChildren(h('div', { class: 'spinner', role: 'status', 'aria-label': 'Verifying' }));
      const ref = reference.value.trim().toUpperCase();
      try {
        output.replaceChildren(resultCard(await api.post('/verify', { incident_reference: ref })));
      } catch (e) {
        output.replaceChildren(resultCard({
          result: 'VERIFICATION_ERROR', incident_reference: ref, message: e.message, checked_at: new Date(),
        }));
      }
      submit.disabled = false;
    },
  }, h('div', { class: 'fields' }, field('Incident reference ID', reference)), h('div', { class: 'actions' }, submit));

  return [
    pageHead('Blockchain verification', 'Compare a stored record with the hash registered on the blockchain.'),
    form, output,
    card('Blockchain transactions', table([
      {
        label: 'Reference',
        render: (t) => h('a', { href: `#/verify?ref=${t.incident_reference}` }, t.incident_reference),
      },
      { label: 'Registration', render: (t) => badge(t.registration_status) },
      { label: 'Transaction', render: (t) => (t.transaction_hash ? h('span', { class: 'mono' }, t.transaction_hash) : '-') },
      { label: 'Block', render: (t) => t.block_number || '-' },
      { label: 'Registered', render: (t) => formatDateTime(t.registered_at) },
    ], transactions.items, 'No registrations yet.'),
    pager(transactions, (page) => go('verify', { ...query, page }))),
  ];
}
