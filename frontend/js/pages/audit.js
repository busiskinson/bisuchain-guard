import { api } from '../api.js';
import { h } from '../lib/dom.js';
import { formatDateTime } from '../lib/format.js';
import { card, field, pageHead, pager, table } from '../lib/ui.js';

const ACTIONS = ['INCIDENT_CREATED', 'INCIDENT_CORRECTED', 'STUDENT_CREATED', 'STUDENT_UPDATED',
  'CATEGORY_SAVED', 'USER_SAVED', 'SETTINGS_UPDATED', 'REPORT_GENERATED', 'CHAIN_REGISTRATION', 'VERIFICATION'];

export default async function audit({ query, go }) {
  const result = await api.get('/audit', query);
  const action = h('select', {
    value: query.action || '', onChange: () => go('audit', { action: action.value }),
  }, h('option', { value: '' }, 'All actions'), ACTIONS.map((a) => h('option', { value: a }, a)));

  return [
    pageHead('Audit logs', 'Append-only history of important actions.'),
    h('div', { class: 'card no-print' }, h('div', { class: 'fields' }, field('Action', action))),
    card(null, table([
      { label: 'When', render: (a) => formatDateTime(a.created_at) },
      { label: 'User', render: (a) => a.user_name || 'System' },
      { label: 'Action', render: (a) => h('span', { class: 'mono' }, a.action) },
      { label: 'Details', render: (a) => (typeof a.details === 'string' ? a.details : JSON.stringify(a.details)) },
    ], result.items, 'No audit entries yet.'), pager(result, (page) => go('audit', { ...query, page }))),
  ];
}
