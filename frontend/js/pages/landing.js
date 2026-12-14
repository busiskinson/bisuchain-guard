// Public introduction to the project. It states only what the system does.
import { h, icon, logo } from '../lib/dom.js';

const CONTRACT = 'https://sepolia.etherscan.io/address/0xFa126aef4A799665BcBBabeCF594B1E3f7A93c0F';
const SOURCE = 'https://github.com/busiskinson/bisuchain-guard';

const PROBLEMS = [
  ['clock', 'Slow manual recording', 'Paper logbooks take time to fill in and are easy to misplace.'],
  ['search', 'Hard to look back', 'Finding one past incident or preparing a report means searching by hand.'],
  ['alert', 'No proof of changes', 'A written or edited entry gives no way to tell whether it was altered later.'],
];

const FEATURES = [
  ['plus', 'Quick incident recording', 'Student, item, reason and an optional photo in one guided form with a final review.'],
  ['list', 'Searchable history', 'Filter by student, category, date or recording guard.'],
  ['chart', 'Reports', 'Daily, weekly, monthly and per-student reports, with CSV export and printing.'],
  ['link', 'Integrity verification', 'Compare any record with the hash registered on the blockchain.'],
  ['users', 'Three user roles', 'Guards record, administrators manage, verifiers check.'],
  ['log', 'Audit trail', 'Important actions are written to a log that cannot be edited.'],
];

const STEPS = [
  ['Record', 'A security guard enters the incident and finalizes it.'],
  ['Store', 'The record and photo are saved in the cloud database.'],
  ['Register', 'Only a reference ID and SHA-256 hash go to the blockchain.'],
  ['Verify', 'The record is hashed again and compared. Any change shows as a mismatch.'],
];

const ROLES = [
  ['shield', 'Security guard', ['Record confiscations', 'Attach a photo when permitted', 'Search their own records']],
  ['settings', 'Administrator', ['Manage students and accounts', 'Review, correct and report', 'Check audit logs']],
  ['check', 'Verifier', ['Look up a reference ID', 'See whether the record is unchanged', 'No student names shown']],
];

const SAFEGUARDS = [
  ['lock', 'No personal data on chain', 'Names, student numbers, photos and descriptions stay in the private database.'],
  ['shield', 'Role-based access', 'Permissions are enforced by the server and by database row-level security.'],
  ['log', 'No silent edits', 'A finalized record is never overwritten. Corrections create a new, linked record.'],
];

const jump = (id) => document.getElementById(id)?.scrollIntoView({ behavior: 'smooth' });

const navButton = (label, id) => h('button', { type: 'button', class: 'nav-link', onClick: () => jump(id) }, label);

const sectionHead = (eyebrow, title, text) => h('header', { class: 'section-head' },
  h('span', { class: 'eyebrow' }, eyebrow), h('h2', {}, title), text && h('p', {}, text));

const tile = ([iconName, title, text]) => h('article', { class: 'glass tile' },
  h('span', { class: 'orb-icon' }, icon(iconName)), h('h3', {}, title), h('p', {}, text));

// A picture of what verification looks like. Clearly marked as an illustration.
const preview = () => h('figure', { class: 'preview', 'aria-label': 'Illustration of a verified sample record' },
  h('div', { class: 'glass preview-card' },
    h('div', { class: 'preview-top' },
      h('div', {}, h('span', { class: 'eyebrow' }, 'Sample record'), h('strong', { class: 'mono' }, 'BCG-2026-SAMPLE')),
      h('span', { class: 'badge ok' }, icon('check'), 'Verified')),
    h('dl', {},
      h('dt', {}, 'Category'), h('dd', {}, 'Sample category'),
      h('dt', {}, 'Recorded by'), h('dd', {}, 'Sample guard'),
      h('dt', {}, 'Network'), h('dd', {}, 'Sepolia testnet')),
    h('div', { class: 'hash-pair' },
      h('span', {}, 'Recalculated'), h('code', {}, '7f3a 91c4 0e2b d85a ...'),
      h('span', {}, 'On chain'), h('code', {}, '7f3a 91c4 0e2b d85a ...'))),
  h('div', { class: 'glass float float-a' }, icon('cloud'), h('span', {}, 'Saved to cloud')),
  h('div', { class: 'glass float float-b' }, icon('cube'), h('span', {}, 'Hash registered')),
  h('figcaption', {}, 'Illustration with sample data'));

// Sections fade in as they scroll into view (only where the browser supports it).
function revealOnScroll(root) {
  if (!('IntersectionObserver' in window)) return;
  const observer = new IntersectionObserver((entries) => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      entry.target.classList.add('in');
      observer.unobserve(entry.target);
    }
  }, { threshold: 0.08 });
  for (const element of root.querySelectorAll('.landing section:not(.hero)')) {
    element.classList.add('reveal');
    observer.observe(element);
  }
}

export default function landing() {
  const signIn = (label, extra = '') => h('a', { class: `btn ${extra}`, href: '#/login' }, label, icon('arrow'));

  const root = h('div', { class: 'landing' },
    h('header', { class: 'glass site-nav' },
      h('div', { class: 'brand' }, logo(), h('strong', {}, 'BISU Chain-Guard')),
      h('nav', { 'aria-label': 'Page sections' },
        navButton('About', 'about'), navButton('Features', 'features'),
        navButton('How it works', 'how'), navButton('Roles', 'roles')),
      signIn('Sign in', 'small-btn')),

    h('main', {},
      h('section', { class: 'hero' },
        h('div', { class: 'hero-copy' },
          h('span', { class: 'eyebrow pill' }, 'Bohol Island State University'),
          h('h1', {}, 'Confiscation records ', h('em', {}, 'you can verify.')),
          h('p', {}, 'A web system for recording and monitoring prohibited items confiscated from students, with cloud storage and blockchain integrity checks.'),
          h('div', { class: 'actions' }, signIn('Sign in to the system'),
            h('button', { type: 'button', class: 'btn ghost', onClick: () => jump('how') }, 'See how it works')),
          h('ul', { class: 'chips' },
            h('li', {}, icon('cloud'), 'Cloud computing'),
            h('li', {}, icon('cube'), 'Blockchain'),
            h('li', {}, icon('lock'), 'Role-based security'))),
        preview()),

      h('section', { id: 'about' },
        sectionHead('About the project', 'Why this system',
          'It is designed around these proposed objectives for campus security record keeping.'),
        h('div', { class: 'tiles three' }, PROBLEMS.map(tile))),

      h('section', { id: 'features' },
        sectionHead('Features', 'Everything from the gate to the report'),
        h('div', { class: 'tiles three' }, FEATURES.map(tile))),

      h('section', { id: 'how' },
        sectionHead('How it works', 'The cloud keeps the record. The blockchain keeps its fingerprint.'),
        h('ol', { class: 'steps' }, STEPS.map(([title, text], index) => h('li', { class: 'glass' },
          h('span', { class: 'step-number' }, String(index + 1)), h('h3', {}, title), h('p', {}, text)))),
        h('p', { class: 'note' }, 'Verification shows that a record is unchanged since it was registered. It does not prove that the incident happened as described.')),

      h('section', { id: 'roles' },
        sectionHead('Roles', 'Each person sees only what their job needs'),
        h('div', { class: 'tiles three' }, ROLES.map(([iconName, title, items]) => h('article', { class: 'glass tile' },
          h('span', { class: 'orb-icon' }, icon(iconName)), h('h3', {}, title),
          h('ul', { class: 'ticks' }, items.map((item) => h('li', {}, icon('check'), item))))))),

      h('section', {},
        sectionHead('Privacy and trust', 'Built to protect student information'),
        h('div', { class: 'tiles three' }, SAFEGUARDS.map(tile))),

      h('section', { class: 'glass cta' },
        logo('cta-logo'),
        h('h2', {}, 'Ready to record or verify?'),
        h('p', {}, 'Accounts are created by the system administrator.'),
        signIn('Sign in'))),

    h('footer', { class: 'site-foot' },
      h('p', {}, 'BISU Chain-Guard. A prototype under development that holds sample data only.'),
      h('p', {},
        h('a', { href: CONTRACT, target: '_blank', rel: 'noopener noreferrer' }, 'Smart contract'),
        h('a', { href: SOURCE, target: '_blank', rel: 'noopener noreferrer' }, 'Source code'))));

  // Observe once the page is in the document.
  queueMicrotask(() => revealOnScroll(root.parentNode || root));
  return root;
}
