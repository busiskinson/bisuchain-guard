import { api } from '../api.js';
import { h } from '../lib/dom.js';
import {
  badge, barList, card, columnChart, incidentColumns, linkButton, pageHead, statCard, table,
} from '../lib/ui.js';

const counts = (data) => h('dl', { class: 'details' },
  Object.entries(data).map(([key, value]) => [h('dt', {}, badge(key)), h('dd', {}, String(value))]));

export default async function dashboard({ user }) {
  const data = await api.get('/dashboard');
  const admin = user.role === 'admin';
  return [
    pageHead(admin ? 'Administrator dashboard' : 'Security guard dashboard',
      admin ? 'All recorded incidents' : 'Incidents you are permitted to view',
      linkButton('Record incident', '#/record', '', 'plus')),
    h('div', { class: 'grid stats' },
      statCard('Total incidents', data.totals.all),
      statCard('Today', data.totals.today),
      statCard('This week', data.totals.week),
      statCard('This month', data.totals.month)),
    h('div', { class: 'grid two' },
      card('Incidents per day, last 14 days', columnChart(data.trend, 'Incidents per day')),
      card('Most frequently confiscated categories', barList(data.top_categories))),
    admin && h('div', { class: 'grid two' },
      card('Blockchain registration', counts(data.chain)),
      card('Verification results', counts(data.verification))),
    card('Recent incidents', table(incidentColumns, data.recent, 'No incidents recorded yet.')),
  ];
}
