import { api } from '../api.js';
import { h } from '../lib/dom.js';
import { button, card, field, incidentColumns, pageHead, pager, table } from '../lib/ui.js';

export default async function history({ user, query, go }) {
  const [categories, guards, result] = await Promise.all([
    api.get('/categories'),
    user.role === 'admin' ? api.get('/guards') : null,
    api.get('/incidents', query),
  ]);

  const q = h('input', { type: 'search', name: 'q', maxlength: '80', value: query.q || '' });
  const category = h('select', { name: 'category', value: query.category || '' },
    h('option', { value: '' }, 'All categories'),
    categories.map((c) => h('option', { value: c.id }, c.name)));
  const from = h('input', { type: 'date', name: 'from', value: query.from || '' });
  const to = h('input', { type: 'date', name: 'to', value: query.to || '' });
  const guard = guards && h('select', { name: 'guard', value: query.guard || '' },
    h('option', { value: '' }, 'All guards'),
    guards.map((g) => h('option', { value: g.id }, g.full_name)));

  const form = h('form', {
    class: 'card no-print',
    onSubmit: (event) => {
      event.preventDefault();
      go('history', Object.fromEntries(new FormData(form)));
    },
  },
  h('div', { class: 'fields' },
    field('Student ID, name or reference', q), field('Category', category),
    field('From date', from), field('To date', to), guard && field('Security guard', guard)),
  h('div', { class: 'actions' }, button('Search', { type: 'submit' }),
    button('Clear', { kind: 'ghost', onClick: () => go('history') })));

  return [
    pageHead('Incident history', user.role === 'admin' ? 'All records' : 'Records you are permitted to view'),
    form,
    card(null, table(incidentColumns, result.items, 'No incidents match these filters.'),
      pager(result, (page) => go('history', { ...query, page }))),
  ];
}
