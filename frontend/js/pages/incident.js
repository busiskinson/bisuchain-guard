import { api } from '../api.js';
import { h } from '../lib/dom.js';
import { formatDateTime } from '../lib/format.js';
import { badge, button, card, linkButton, pageHead, toast } from '../lib/ui.js';

const details = (rows) => h('dl', { class: 'details' },
  rows.filter(([, v]) => v !== null && v !== undefined && v !== '')
    .map(([k, v]) => [h('dt', {}, k), h('dd', {}, v)]));

const recordLink = (r) => r && h('a', { href: `#/incident/${r.id}` }, r.incident_reference);

export default async function incident({ user, param, refresh }) {
  const r = await api.get(`/incidents/${encodeURIComponent(param)}`);
  const chain = r.chain || {};
  const admin = user.role === 'admin';

  const retry = button('Retry registration', {
    kind: 'ghost',
    onClick: async () => {
      retry.disabled = true;
      try {
        await api.post(`/incidents/${r.id}/retry-registration`);
        toast('Registration sent.');
        refresh();
      } catch (e) {
        toast(e.message, 'bad');
        retry.disabled = false;
      }
    },
  });

  const explorer = chain.transaction_hash && chain.network_name === 'sepolia'
    && h('a', { href: `https://sepolia.etherscan.io/tx/${encodeURIComponent(chain.transaction_hash)}`, target: '_blank', rel: 'noopener noreferrer' }, 'View on Etherscan');

  return [
    pageHead(r.incident_reference, 'Incident details',
      admin && linkButton('Verify integrity', `#/verify?ref=${r.incident_reference}`, '', 'link'),
      admin && r.status === 'finalized' && linkButton('Correct record', `#/record?correct=${r.id}`, 'ghost')),
    r.superseded_by && card(null, h('p', {}, 'This record was corrected. The current version is ', recordLink(r.superseded_by), '.')),
    h('div', { class: 'grid two' },
      card('Incident', details([
        ['Status', badge(r.status)],
        ['Date and time', formatDateTime(r.incident_datetime)],
        ['Student ID', r.student_number],
        ['Student name', r.student_name],
        ['Category', r.category],
        ['Item name', r.item_name],
        ['Description', r.item_description],
        ['Reason', r.reason],
        ['Recorded by', r.recorded_by_name],
        ['Replaces', recordLink(r.supersedes)],
        ['Correction reason', r.correction_reason],
      ])),
      h('div', { class: 'grid' },
        card('Blockchain', details([
          ['Registration', badge(chain.registration_status)],
          ['Network', chain.network_name],
          ['Record hash', chain.record_hash && h('span', { class: 'mono' }, chain.record_hash)],
          ['Transaction', chain.transaction_hash && h('span', { class: 'mono' }, chain.transaction_hash)],
          ['Block', chain.block_number],
          ['Registered', chain.registered_at && formatDateTime(chain.registered_at)],
          ['Error', chain.error_message],
          ['Last check', r.last_verification && badge(r.last_verification.result)],
          ['Explorer', explorer],
        ]), admin && ['pending', 'submitted', 'failed'].includes(chain.registration_status) && h('div', {}, retry)),
        card('Supporting photo', r.photo_url
          ? h('img', { class: 'photo', src: r.photo_url, alt: `Supporting photo for ${r.incident_reference}` })
          : h('p', { class: 'muted' }, 'No photo attached.')))),
  ];
}
