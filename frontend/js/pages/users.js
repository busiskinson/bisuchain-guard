import { api } from '../api.js';
import { h } from '../lib/dom.js';
import { badge, button, card, field, openDialog, pageHead, table, toast } from '../lib/ui.js';

const ROLES = { security_guard: 'Security guard', admin: 'Administrator', verifier: 'Verifier' };

const roleSelect = (value) => h('select', { value, required: true },
  Object.entries(ROLES).map(([v, label]) => h('option', { value: v }, label)));

export default async function users({ user, refresh }) {
  const accounts = await api.get('/users');
  const done = (saved) => { if (saved) { toast('Account saved.'); refresh(); } };

  async function add() {
    const name = h('input', { required: true, maxlength: '120' });
    const email = h('input', { type: 'email', required: true });
    const role = roleSelect('security_guard');
    const password = h('input', { type: 'password', required: true, minlength: '12', autocomplete: 'new-password' });
    done(await openDialog({
      title: 'Add account',
      content: h('div', { class: 'fields' }, field('Full name', name), field('Email', email),
        field('Role', role), field('Temporary password', password, { hint: 'At least 12 characters. Give it to the person privately.' })),
      onConfirm: () => api.post('/users', {
        full_name: name.value.trim(), email: email.value.trim(), role: role.value, password: password.value,
      }),
    }));
  }

  async function changeRole(account) {
    const role = roleSelect(account.role);
    done(await openDialog({
      title: `Change role: ${account.full_name}`,
      content: field('Role', role),
      onConfirm: () => api.patch(`/users/${account.id}`, { role: role.value }),
    }));
  }

  async function setActive(account, active) {
    done(await openDialog({
      title: `${active ? 'Activate' : 'Deactivate'} ${account.full_name}?`,
      content: h('p', {}, active
        ? 'This person will be able to sign in and use the system.'
        : 'This person will lose access. Their past records are kept.'),
      confirmText: active ? 'Activate' : 'Deactivate',
      danger: !active,
      onConfirm: () => api.patch(`/users/${account.id}`, { is_active: active }),
    }));
  }

  return [
    pageHead('User accounts', 'Manage security guards, administrators and verifiers.',
      button('Add account', { onClick: add }, 'plus')),
    card(null, table([
      { label: 'Name', render: (a) => a.full_name },
      { label: 'Email', render: (a) => a.email },
      { label: 'Role', render: (a) => ROLES[a.role] },
      { label: 'Status', render: (a) => h('span', { class: `badge ${a.is_active ? 'ok' : ''}` }, a.is_active ? 'Active' : 'Inactive') },
      {
        label: 'Actions',
        render: (a) => (a.id === user.id ? h('span', { class: 'muted small' }, 'Your account')
          : h('span', { class: 'actions' },
            button('Role', { kind: 'ghost', 'aria-label': `Change role of ${a.full_name}`, onClick: () => changeRole(a) }),
            button(a.is_active ? 'Deactivate' : 'Activate', { kind: 'ghost', onClick: () => setActive(a, !a.is_active) }))),
      },
    ], accounts, 'No accounts.')),
  ];
}
