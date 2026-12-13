import { api } from '../api.js';
import { h } from '../lib/dom.js';
import { button, card, field, openDialog, pageHead, table, toast } from '../lib/ui.js';

export default async function settings({ refresh }) {
  const [current, categories] = await Promise.all([api.get('/settings'), api.get('/categories')]);

  const school = h('input', { value: current.school_name, required: true, maxlength: '120' });
  const viewAll = h('input', { type: 'checkbox', checked: current.guards_can_view_all });
  const photos = h('input', { type: 'checkbox', checked: current.photos_enabled });
  const save = button('Save settings', { type: 'submit' });
  const policy = h('form', {
    class: 'card',
    onSubmit: async (event) => {
      event.preventDefault();
      save.disabled = true;
      try {
        await api.put('/settings', {
          school_name: school.value.trim(), guards_can_view_all: viewAll.checked, photos_enabled: photos.checked,
        });
        toast('Settings saved.');
      } catch (e) {
        toast(e.message, 'bad');
      }
      save.disabled = false;
    },
  }, h('h2', {}, 'School policy'), h('div', { class: 'fields' }, field('School name', school, { wide: true })),
  h('label', { class: 'check' }, viewAll, 'Security guards can view all incidents, not only their own'),
  h('label', { class: 'check' }, photos, 'Allow supporting photos on incidents'),
  h('div', {}, save));

  async function editCategory(category) {
    const name = h('input', { required: true, minlength: '2', maxlength: '80', value: category?.name || '' });
    const saved = await openDialog({
      title: category ? 'Rename category' : 'Add category',
      content: field('Category name', name, { hint: 'Past records keep the name they were finalized with.' }),
      onConfirm: () => (category
        ? api.put(`/categories/${category.id}`, { name: name.value.trim() })
        : api.post('/categories', { name: name.value.trim() })),
    });
    if (saved) refresh();
  }

  async function toggle(category) {
    try {
      await api.put(`/categories/${category.id}`, { is_active: !category.is_active });
      refresh();
    } catch (e) {
      toast(e.message, 'bad');
    }
  }

  return [
    pageHead('Settings', 'Adjust the system to the school\'s actual policies.'),
    policy,
    card('Prohibited item categories',
      h('div', {}, button('Add category', { onClick: () => editCategory() }, 'plus')),
      table([
        { label: 'Category', render: (c) => c.name },
        { label: 'Status', render: (c) => h('span', { class: `badge ${c.is_active ? 'ok' : ''}` }, c.is_active ? 'Active' : 'Hidden') },
        {
          label: 'Actions',
          render: (c) => h('span', { class: 'actions' },
            button('Rename', { kind: 'ghost', 'aria-label': `Rename ${c.name}`, onClick: () => editCategory(c) }),
            button(c.is_active ? 'Hide' : 'Show', { kind: 'ghost', onClick: () => toggle(c) })),
        },
      ], categories, 'No categories yet.')),
  ];
}
