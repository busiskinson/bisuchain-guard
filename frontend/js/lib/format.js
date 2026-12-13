// Pure helpers (no DOM) so they can be unit tested.
export const TIME_ZONE = 'Asia/Manila';

const dateTime = new Intl.DateTimeFormat('en-PH', { timeZone: TIME_ZONE, dateStyle: 'medium', timeStyle: 'short' });
const dayParts = new Intl.DateTimeFormat('en-CA', { timeZone: TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit' });

export const formatDateTime = (value) => (value ? dateTime.format(new Date(value)) : '-');

// YYYY-MM-DD as seen in the school's time zone.
export const dayKey = (value = new Date()) => dayParts.format(new Date(value));

function csvCell(value) {
  let text = value === null || value === undefined ? '' : String(value);
  // Stop spreadsheet programs from running user text as a formula.
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

export function toCsv(rows) {
  return rows.map((row) => row.map(csvCell).join(',')).join('\r\n');
}
