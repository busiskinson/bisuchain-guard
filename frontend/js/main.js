// App shell and hash router. The menu hides pages a role cannot use, but the
// real permission checks are in the API and the database.
import { api } from './api.js';
import { demoMode } from './config.js';
import { h, icon, logo } from './lib/dom.js';
import { publicScreen } from './lib/route.js';
import { button, card, pageHead, toast } from './lib/ui.js';
import { demoRole, getToken, signOut } from './session.js';
import audit from './pages/audit.js';
import dashboard from './pages/dashboard.js';
import history from './pages/history.js';
import incident from './pages/incident.js';
import landing from './pages/landing.js';
import login from './pages/login.js';
import record from './pages/record.js';
import reports from './pages/reports.js';
import settings from './pages/settings.js';
import students from './pages/students.js';
import users from './pages/users.js';
import verify from './pages/verify.js';

const ADMIN = ['admin'];
const STAFF = ['admin', 'security_guard'];

const ROUTES = {
  dashboard: { title: 'Dashboard', icon: 'home', roles: STAFF, page: dashboard },
  record: { title: 'Record incident', icon: 'plus', roles: STAFF, page: record },
  history: { title: 'Incident history', icon: 'list', roles: STAFF, page: history },
  incident: { title: 'Incident details', roles: STAFF, page: incident },
  students: { title: 'Students', icon: 'users', roles: ADMIN, page: students },
  verify: { title: 'Verification', icon: 'link', roles: ['admin', 'verifier'], page: verify },
  reports: { title: 'Reports', icon: 'chart', roles: ADMIN, page: reports },
  users: { title: 'User accounts', icon: 'account', roles: ADMIN, page: users },
  audit: { title: 'Audit logs', icon: 'log', roles: ADMIN, page: audit },
  settings: { title: 'Settings', icon: 'settings', roles: ADMIN, page: settings },
};

const ROLE_NAMES = { admin: 'Administrator', security_guard: 'Security guard', verifier: 'Verifier' };
const app = document.getElementById('app');
let user = null;
let renderCount = 0;

const home = () => (user.role === 'verifier' ? 'verify' : 'dashboard');

function parseHash() {
  const [path, search] = location.hash.replace(/^#\/?/, '').split('?');
  const [name, param] = path.split('/');
  return { name, param, query: Object.fromEntries(new URLSearchParams(search)) };
}

async function logout() {
  await signOut();
  user = null;
  location.hash = '#/login';
  render();
}

function shell(activeName) {
  const root = h('div', { class: 'shell' });
  const close = () => root.classList.remove('open');
  const nav = h('nav', { class: 'nav', 'aria-label': 'Main' },
    Object.entries(ROUTES)
      .filter(([, r]) => r.icon && r.roles.includes(user.role))
      .map(([name, r]) => h('a', {
        href: `#/${name}`, 'aria-current': name === activeName ? 'page' : false, onClick: close,
      }, icon(r.icon), r.title)));
  const content = h('main', { class: 'content', id: 'content', tabindex: '-1' });
  root.append(
    h('button', { class: 'skip', onClick: () => content.focus() }, 'Skip to content'),
    h('aside', { class: 'sidebar' },
      h('div', { class: 'brand' }, logo(),
        h('div', {}, h('strong', {}, 'BISU Chain-Guard'), h('span', {}, 'Confiscation records'))),
      nav),
    h('button', { class: 'scrim', 'aria-label': 'Close menu', onClick: close }),
    h('div', { class: 'main' },
      h('header', { class: 'topbar' },
        button('', { kind: 'ghost menu-btn', 'aria-label': 'Open menu', onClick: () => root.classList.add('open') }, 'menu'),
        h('div', { class: 'who' }, h('strong', {}, user.full_name), h('br'),
          h('span', { class: 'muted small' }, ROLE_NAMES[user.role])),
        button('', { kind: 'ghost', 'aria-label': 'Sign out', title: 'Sign out', onClick: logout }, 'logout')),
      demoMode && h('div', { class: 'banner' },
        'SAMPLE DATA: demo mode. Nothing is saved to the cloud or a blockchain.'),
      content));
  return { root, content };
}

async function loadUser() {
  if (demoMode ? !demoRole() : !(await getToken())) return null;
  return api.get('/me');
}

async function render() {
  const current = ++renderCount;
  document.querySelectorAll('dialog').forEach((d) => d.close());
  const route = parseHash();

  if (!user) {
    try {
      user = await loadUser();
    } catch (error) {
      toast(error.message, 'bad');
      await signOut().catch(() => {});
    }
  }
  if (current !== renderCount) return;

  if (!user) {
    const screen = publicScreen(route.name);
    document.title = screen === 'login' ? 'Sign in - BISU Chain-Guard' : 'BISU Chain-Guard: confiscation records you can verify';
    app.replaceChildren(screen === 'login' ? login(() => { location.hash = '#/'; render(); }) : landing());
    window.scrollTo(0, 0);
    return;
  }

  const definition = ROUTES[route.name];
  if (!definition?.roles.includes(user.role)) {
    location.replace(`#/${home()}`);
    return;
  }

  document.title = `${definition.title} - BISU Chain-Guard`;
  const { root, content } = shell(route.name);
  content.append(h('div', { class: 'spinner', role: 'status', 'aria-label': 'Loading' }));
  app.replaceChildren(root);

  try {
    const nodes = await definition.page({
      user, param: route.param, query: route.query,
      refresh: render,
      // Changing the query keeps filters bookmarkable.
      go: (name, query) => {
        const search = new URLSearchParams(Object.entries(query || {}).filter(([, v]) => v)).toString();
        const next = `#/${name}${search ? `?${search}` : ''}`;
        if (location.hash === next) render();
        else location.hash = next;
      },
    });
    if (current !== renderCount) return;
    content.replaceChildren(...[nodes].flat().filter(Boolean));
    content.querySelector('h1')?.focus({ preventScroll: true });
    window.scrollTo(0, 0);
  } catch (error) {
    if (current !== renderCount) return;
    if (error.status === 401) { await logout(); return; }
    content.replaceChildren(pageHead(definition.title),
      card('Something went wrong', h('p', {}, error.message),
        h('div', {}, button('Try again', { onClick: render }))));
  }
}

window.addEventListener('hashchange', render);
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') document.querySelector('.shell.open')?.classList.remove('open');
});
render();
