import { config, demoMode } from '../config.js';
import { h, logo } from '../lib/dom.js';
import { button, card, field, validate } from '../lib/ui.js';
import { demoSignIn, signIn } from '../session.js';

export default function login(onSignedIn) {
  const error = h('p', { class: 'form-error', role: 'alert', hidden: true });
  const email = h('input', { type: 'email', required: true, autocomplete: 'username' });
  const password = h('input', { type: 'password', required: true, autocomplete: 'current-password' });
  const submit = button('Sign in', { type: 'submit' });

  const form = h('form', {
    class: 'card', novalidate: true,
    onSubmit: async (event) => {
      event.preventDefault();
      error.hidden = true;
      if (!validate(form)) return;
      submit.disabled = true;
      try {
        await signIn(email.value.trim(), password.value);
        onSignedIn();
      } catch (e) {
        error.textContent = e.message;
        error.hidden = false;
        submit.disabled = false;
      }
    },
  }, h('h2', {}, 'Sign in'), field('Email', email), field('Password', password), error, submit,
  h('p', { class: 'muted small' }, 'Accounts are created by your administrator.'));

  const demo = card('Demo sign in',
    h('p', { class: 'muted small' }, 'No password needed. Pick a role to look around.'),
    [['admin', 'Administrator'], ['security_guard', 'Security guard'], ['verifier', 'Verifier']]
      .map(([role, label]) => button(`Continue as ${label}`, {
        kind: role === 'admin' ? '' : 'ghost',
        onClick: () => { demoSignIn(role); onSignedIn(); },
      })));

  let panel = form;
  if (demoMode) panel = demo;
  else if (!config.supabaseUrl) {
    panel = card('Not configured', h('p', {}, 'The administrator has not connected this site to its database yet.'));
  }

  return h('div', { class: 'login' },
    h('aside', {}, logo('login-logo', true), h('h1', {}, 'BISU Chain-Guard'),
      h('p', {}, 'Prohibited items confiscation recording and monitoring for Bohol Island State University.')),
    h('section', {}, h('a', { class: 'back', href: '#/' }, 'Back to home'), demoMode && h('p', { class: 'banner' }, 'SAMPLE DATA: demo mode. These are not real BISU records.'), panel));
}
