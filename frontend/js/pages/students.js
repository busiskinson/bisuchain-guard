import { api } from '../api.js';
import { h } from '../lib/dom.js';
import { button, card, field, openDialog, pageHead, pager, table, toast } from '../lib/ui.js';

export default async function students({ query, go, refresh }) {
  const result = await api.get('/students', query);

  async function edit(student) {
    const input = (key, props) => h('input', { name: key, value: student?.[key] ?? '', ...props });
    const fields = h('div', { class: 'fields' },
      field('Student ID', input('student_number', { required: true, maxlength: '30', pattern: '[A-Za-z0-9\\-]{3,30}' })),
      field('Full name', input('full_name', { required: true, minlength: '2', maxlength: '120' })),
      field('Course or program', input('course', { maxlength: '120' })),
      field('Year level', input('year_level', { type: 'number', min: '1', max: '6' })),
      field('Section', input('section', { maxlength: '30' })));
    const saved = await openDialog({
      title: student ? 'Update student' : 'Add student',
      content: fields,
      onConfirm: () => {
        const body = {};
        for (const el of fields.querySelectorAll('input')) body[el.name] = el.value.trim() || null;
        body.year_level = body.year_level && Number(body.year_level);
        return student ? api.put(`/students/${student.id}`, body) : api.post('/students', body);
      },
    });
    if (saved) { toast('Student saved.'); refresh(); }
  }

  const q = h('input', { type: 'search', name: 'q', value: query.q || '', maxlength: '80' });
  const search = h('form', {
    class: 'card no-print',
    onSubmit: (e) => { e.preventDefault(); go('students', { q: q.value.trim() }); },
  }, h('div', { class: 'fields' }, field('Search by student ID or name', q)),
  h('div', { class: 'actions' }, button('Search', { type: 'submit' })));

  return [
    pageHead('Student records', 'Only the details needed to identify a student are stored.',
      button('Add student', { onClick: () => edit() }, 'plus')),
    search,
    card(null, table([
      { label: 'Student ID', render: (s) => s.student_number },
      { label: 'Name', render: (s) => s.full_name },
      { label: 'Course or program', render: (s) => s.course || '-' },
      { label: 'Year', render: (s) => s.year_level || '-' },
      { label: 'Section', render: (s) => s.section || '-' },
      { label: 'Actions', render: (s) => button('Edit', { kind: 'ghost', 'aria-label': `Edit ${s.full_name}`, onClick: () => edit(s) }) },
    ], result.items, 'No students found.'), pager(result, (page) => go('students', { ...query, page }))),
  ];
}
