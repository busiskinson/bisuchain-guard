// Reusable interface components.
import { h, icon } from './dom.js';
import { formatDateTime } from './format.js';

export const pageHead = (title, subtitle, ...actions) => h('div', { class: 'page-head' },
  h('div', {}, h('h1', { tabindex: '-1' }, title), subtitle && h('p', { class: 'muted' }, subtitle)),
  h('div', { class: 'actions no-print' }, actions));

export const card = (title, ...children) => h('section', { class: 'card' }, title && h('h2', {}, title), children);

export const statCard = (label, value, hint) => h('div', { class: 'card stat' },
  h('span', { class: 'muted small' }, label), h('span', { class: 'value' }, String(value)),
  hint && h('span', { class: 'muted small' }, hint));

export const button = (label, props = {}, iconName) => {
  const { kind, ...rest } = props;
  return h('button', { type: 'button', ...rest, class: `btn ${kind || ''}` }, iconName && icon(iconName), label);
};

export const linkButton = (label, href, kind = '', iconName) =>
  h('a', { class: `btn ${kind}`, href }, iconName && icon(iconName), label);

const BADGES = {
  confirmed: ['ok', 'check', 'Registered on chain'],
  submitted: ['warn', 'clock', 'Waiting for block'],
  pending: ['', 'clock', 'Not yet registered'],
  failed: ['bad', 'alert', 'Registration failed'],
  VERIFIED: ['ok', 'check', 'Verified'],
  INTEGRITY_MISMATCH: ['bad', 'alert', 'Integrity mismatch'],
  NOT_REGISTERED: ['warn', 'alert', 'Not registered'],
  VERIFICATION_ERROR: ['', 'alert', 'Verification error'],
  finalized: ['ok', 'check', 'Finalized'],
  superseded: ['warn', 'clock', 'Superseded'],
};

export function badge(key) {
  const [kind, iconName, label] = BADGES[key] || ['', 'clock', key || '-'];
  return h('span', { class: `badge ${kind}` }, icon(iconName), label);
}

export function table(columns, rows, emptyText = 'No records found.') {
  if (!rows.length) return h('p', { class: 'empty' }, emptyText);
  return h('div', { class: 'table-wrap' }, h('table', { class: 'stack' },
    h('thead', {}, h('tr', {}, columns.map((c) => h('th', { scope: 'col' }, c.label)))),
    h('tbody', {}, rows.map((row) => h('tr', {}, columns.map((c) =>
      h('td', { 'data-label': c.label }, h('span', {}, c.render(row) ?? '-'))))))));
}

export const incidentColumns = [
  { label: 'Reference', render: (r) => h('a', { href: `#/incident/${r.id}` }, r.incident_reference) },
  { label: 'Date and time', render: (r) => formatDateTime(r.incident_datetime) },
  { label: 'Student', render: (r) => h('span', {}, r.student_name, h('br'), h('span', { class: 'muted small' }, r.student_number)) },
  { label: 'Item', render: (r) => h('span', {}, r.item_name, h('br'), h('span', { class: 'muted small' }, r.category)) },
  { label: 'Recorded by', render: (r) => r.recorded_by_name },
  { label: 'Blockchain', render: (r) => (r.status === 'superseded' ? badge('superseded') : badge(r.chain_status)) },
];

export function pager({ page, page_size: size, total }, onPage) {
  const pages = Math.max(1, Math.ceil(total / size));
  return h('div', { class: 'pager no-print' },
    h('span', { class: 'muted small' }, `${total} result(s), page ${page} of ${pages}`),
    button('Previous', { kind: 'ghost', disabled: page <= 1, onClick: () => onPage(page - 1) }),
    button('Next', { kind: 'ghost', disabled: page >= pages, onClick: () => onPage(page + 1) }));
}

// Horizontal bars for comparing a few named amounts.
export function barList(data, emptyText = 'No data yet.') {
  if (!data.length) return h('p', { class: 'empty' }, emptyText);
  const max = Math.max(...data.map((d) => d.count), 1);
  return h('ul', { class: 'bars' }, data.map((d) => {
    const fill = h('span', { class: 'fill' });
    fill.style.width = `${(d.count / max) * 100}%`;
    return h('li', {}, h('span', {}, d.name), h('strong', {}, String(d.count)),
      h('span', { class: 'track', 'aria-hidden': 'true' }, fill));
  }));
}

// Small daily column chart; each column shows its value on hover or focus.
export function columnChart(data, label) {
  const max = Math.max(...data.map((d) => d.count), 1);
  return h('figure', { class: 'chart' },
    h('div', { class: 'columns', role: 'group', 'aria-label': label }, data.map((d) => {
      const fill = h('span', { class: 'fill' });
      fill.style.height = `${(d.count / max) * 100}%`;
      const text = `${d.date}: ${d.count}`;
      return h('div', { class: 'col', tabindex: '0', 'aria-label': text },
        h('span', { class: 'tip' }, text), fill);
    })),
    h('div', { class: 'axis' }, h('span', {}, data[0]?.date || ''), h('span', {}, `Highest day: ${max}`),
      h('span', {}, data.at(-1)?.date || '')));
}

let fieldId = 0;
export function field(label, control, { hint, wide } = {}) {
  fieldId += 1;
  control.id ||= `f${fieldId}`;
  const error = h('span', { class: 'error', id: `${control.id}-error` });
  control.setAttribute('aria-describedby', error.id);
  return h('div', { class: `field ${wide ? 'wide' : ''}` },
    h('label', { for: control.id }, label, control.required ? ' *' : ''),
    control, hint && h('span', { class: 'hint' }, hint), error);
}

// Shows each browser validation message beside its own field.
export function validate(form) {
  let firstBad = null;
  for (const control of form.querySelectorAll('input, select, textarea')) {
    if (control.type !== 'file' && typeof control.value === 'string' && control.required && !control.value.trim()) {
      control.value = '';
    }
    const ok = control.checkValidity();
    control.setAttribute('aria-invalid', String(!ok));
    const slot = form.querySelector(`#${control.id}-error`);
    if (slot) slot.textContent = ok ? '' : control.validationMessage;
    if (!ok) firstBad ||= control;
  }
  firstBad?.focus();
  return !firstBad;
}

export function toast(message, kind = '') {
  const node = h('div', { class: `toast ${kind}` }, message);
  document.getElementById('toasts').append(node);
  setTimeout(() => node.remove(), 5000);
}

// Resolves true when confirmed. `onConfirm` may throw to keep the dialog open.
export function openDialog({ title, content, confirmText = 'Save', danger, onConfirm }) {
  return new Promise((resolve) => {
    const error = h('p', { class: 'form-error', role: 'alert', hidden: true });
    let done = false;
    const ok = button(confirmText, { type: 'submit', kind: danger ? 'danger' : '' });
    const form = h('form', { novalidate: true }, h('h2', {}, title), content, error,
      h('div', { class: 'actions' }, button('Cancel', { kind: 'ghost', onClick: () => dialog.close() }), ok));
    const dialog = h('dialog', {}, form);
    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      if (!validate(form)) return;
      ok.disabled = true;
      try {
        await onConfirm?.();
        done = true;
        dialog.close();
      } catch (e) {
        error.textContent = e.message;
        error.hidden = false;
        ok.disabled = false;
      }
    });
    dialog.addEventListener('close', () => { dialog.remove(); resolve(done); });
    document.body.append(dialog);
    dialog.showModal();
  });
}

export function download(filename, text, type = 'text/csv;charset=utf-8') {
  const url = URL.createObjectURL(new Blob(['﻿', text], { type }));
  const link = h('a', { href: url, download: filename });
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
