// New incident, or (administrator) a correction of a finalized one.
import { api } from '../api.js';
import { h } from '../lib/dom.js';
import { button, card, field, openDialog, pageHead, toast, validate } from '../lib/ui.js';

const PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const MAX_PHOTO = 5 * 1024 * 1024;

export default async function record({ user, query, go }) {
  const correcting = user.role === 'admin' && query.correct;
  const [categories, settings, original] = await Promise.all([
    api.get('/categories'), api.get('/settings'),
    correcting ? api.get(`/incidents/${encodeURIComponent(query.correct)}`) : null,
  ]);
  const value = (key) => original?.[key] || '';

  const number = h('input', {
    name: 'student_number', required: true, maxlength: '30', pattern: '[A-Za-z0-9\\-]{3,30}',
    title: '3 to 30 letters, numbers or dashes', value: value('student_number'),
  });
  const name = h('input', { name: 'student_name', required: true, minlength: '2', maxlength: '120', value: value('student_name') });
  const found = h('span', { class: 'hint', role: 'status' });
  number.addEventListener('change', async () => {
    found.textContent = '';
    name.readOnly = false;
    if (!number.checkValidity() || !number.value) return;
    try {
      const { full_name: fullName } = await api.get('/students/lookup', { number: number.value.trim() });
      if (fullName) {
        name.value = fullName;
        name.readOnly = true;
        found.textContent = 'Name filled from the student registry.';
      } else {
        found.textContent = 'New student number: it will be added to the registry.';
      }
    } catch (e) {
      found.textContent = e.message;
    }
  });

  const category = h('select', { name: 'category_id', required: true },
    h('option', { value: '' }, 'Choose a category'),
    categories.filter((c) => c.is_active).map((c) => h('option', { value: c.id }, c.name)));
  if (original) category.value = original.category_id;
  const item = h('input', { name: 'item_name', required: true, minlength: '2', maxlength: '120', value: value('item_name') });
  const description = h('textarea', { name: 'item_description', required: true, minlength: '3', maxlength: '2000' }, value('item_description'));
  const reason = h('textarea', { name: 'reason', required: true, minlength: '3', maxlength: '2000' }, value('reason'));
  const correction = correcting && h('textarea', { name: 'correction_reason', required: true, minlength: '3', maxlength: '2000' });

  const photo = h('input', { type: 'file', name: 'photo', accept: PHOTO_TYPES.join(',') });
  photo.addEventListener('change', () => {
    const file = photo.files[0];
    let message = '';
    if (file && !PHOTO_TYPES.includes(file.type)) message = 'Use a JPG, PNG or WebP image.';
    else if (file && file.size > MAX_PHOTO) message = 'The photo must be 5 MB or smaller.';
    photo.setCustomValidity(message);
  });

  const readOnly = (text) => h('input', { readonly: true, value: text });
  const error = h('p', { class: 'form-error', role: 'alert', hidden: true });
  const submit = button(correcting ? 'Save correction' : 'Review and submit', { type: 'submit' });

  async function save() {
    const data = new FormData(form);
    for (const [key, v] of [...data]) {
      if (typeof v === 'string') data.set(key, v.trim());
      else if (!v.size) data.delete(key);
    }
    const saved = await api.post(correcting ? `/incidents/${original.id}/corrections` : '/incidents', data);
    toast(`Saved as ${saved.incident_reference}`);
    go(`incident/${saved.id}`);
  }

  const form = h('form', {
    class: 'card', novalidate: true,
    onSubmit: async (event) => {
      event.preventDefault();
      error.hidden = true;
      if (!validate(form)) return;
      const summary = [['Student', `${name.value} (${number.value})`],
        ['Category', category.selectedOptions[0].textContent], ['Item', item.value],
        ['Description', description.value], ['Reason', reason.value],
        ['Photo', photo.files[0]?.name || 'None']];
      await openDialog({
        title: 'Confirm submission',
        confirmText: 'Finalize record',
        content: h('div', {},
          h('dl', { class: 'details' }, summary.map(([k, v]) => [h('dt', {}, k), h('dd', {}, v)])),
          h('p', { class: 'muted small' },
            'A finalized record cannot be edited or deleted. Mistakes are fixed by an administrator correction.')),
        onConfirm: save,
      });
    },
  },
  h('div', { class: 'fields' },
    field('Incident reference number', readOnly('Assigned when submitted')),
    field('Incident date and time', readOnly('Recorded automatically on submission')),
    field('Recorded by', readOnly(user.full_name)),
    field('Student ID', number),
    (() => { const f = field('Student name', name); f.append(found); return f; })(),
    field('Prohibited item category', category),
    field('Item name', item),
    field('Item description', description, { wide: true }),
    field('Reason for confiscation', reason, { wide: true }),
    settings.photos_enabled && field('Supporting photo (optional)', photo, {
      wide: true, hint: 'JPG, PNG or WebP, up to 5 MB. Only attach photos school policy permits.',
    }),
    correction && field('Reason for this correction', correction, { wide: true })),
  error, h('div', { class: 'actions' }, submit));

  return [
    pageHead(correcting ? `Correct ${original.incident_reference}` : 'Record confiscation',
      correcting ? 'Creates a new record; the original is kept and marked superseded.' : 'Fields marked * are required.'),
    categories.some((c) => c.is_active) ? form
      : card(null, h('p', {}, 'No categories yet. An administrator must add one in Settings.')),
  ];
}
