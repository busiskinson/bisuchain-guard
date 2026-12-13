// Daily, weekly, monthly and student reports with CSV and print-to-PDF export.
import { api } from '../api.js';
import { demoMode } from '../config.js';
import { h } from '../lib/dom.js';
import { dayKey, formatDateTime, toCsv } from '../lib/format.js';
import {
  barList, button, card, download, field, incidentColumns, pageHead, statCard, table,
} from '../lib/ui.js';

const TITLES = {
  daily: 'Daily incident report', weekly: 'Weekly incident report',
  monthly: 'Monthly incident report', student: 'Student incident history',
};

function exportCsv(title, period, report) {
  const rows = [
    [demoMode ? `SAMPLE DATA - ${title}` : title], [period], [],
    ['Reference', 'Date and time', 'Student ID', 'Student name', 'Category', 'Item', 'Description', 'Reason', 'Recorded by'],
    ...report.items.map((r) => [r.incident_reference, formatDateTime(r.incident_datetime), r.student_number,
      r.student_name, r.category, r.item_name, r.item_description, r.reason, r.recorded_by_name]),
    [], ['Category', 'Count'], ...report.stats.map((s) => [s.name, s.count]),
  ];
  download(`${demoMode ? 'sample-' : ''}${title.toLowerCase().replaceAll(' ', '-')}-${dayKey()}.csv`, toCsv(rows));
}

export default async function reports({ query, go }) {
  const type = TITLES[query.type] ? query.type : 'daily';
  const typeSelect = h('select', { name: 'type', value: type },
    Object.entries(TITLES).map(([v, label]) => h('option', { value: v }, label)));
  const date = h('input', { type: 'date', name: 'date', value: query.date || dayKey(), required: true });
  const student = h('input', { name: 'student_number', value: query.student_number || '', maxlength: '30' });
  const dateField = field('Date within the period', date);
  const studentField = field('Student ID', student);
  const toggle = () => {
    const isStudent = typeSelect.value === 'student';
    dateField.hidden = isStudent;
    studentField.hidden = !isStudent;
    student.required = isStudent;
    date.required = !isStudent;
  };
  typeSelect.addEventListener('change', toggle);
  toggle();

  const form = h('form', {
    class: 'card no-print',
    onSubmit: (event) => {
      event.preventDefault();
      go('reports', typeSelect.value === 'student'
        ? { type: 'student', student_number: student.value.trim() }
        : { type: typeSelect.value, date: date.value });
    },
  }, h('div', { class: 'fields' }, field('Report type', typeSelect), dateField, studentField),
  h('div', { class: 'actions' }, button('Generate report', { type: 'submit' })));

  if (!query.type) {
    return [pageHead('Reports and analytics', 'Choose a report type, then generate.'), form];
  }

  const report = await api.get('/reports', {
    type, date: query.date || dayKey(), student_number: query.student_number,
  });
  const title = TITLES[type];
  const period = type === 'student' ? `Student ID: ${query.student_number}` : `Period: ${report.from} to ${report.to}`;

  return [
    pageHead(title, `${period}. Generated ${formatDateTime(new Date())}.`,
      button('Export CSV', { kind: 'ghost', onClick: () => exportCsv(title, period, report) }),
      button('Print / save as PDF', { kind: 'ghost', onClick: () => window.print() })),
    form,
    h('div', { class: 'grid stats' }, statCard('Incidents', report.total),
      statCard('Categories involved', report.stats.length)),
    card('Prohibited item statistics', barList(report.stats, 'No incidents in this period.')),
    card('Incidents', table(incidentColumns, report.items, 'No incidents in this period.')),
  ];
}
