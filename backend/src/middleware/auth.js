'use strict';

const { HttpError } = require('../lib/errors');

// Who is calling? The token proves identity; the database decides the role, so
// a deactivated account loses access on its very next request.
const authenticate = ({ auth, db }) => async (req, res, next) => {
  const token = /^Bearer (.+)$/.exec(req.get('authorization') || '')?.[1];
  const identity = token && await auth.verifyToken(token);
  if (!identity) throw new HttpError(401, 'Please sign in again.');
  const [profile] = await db.system((q) => q(
    'select id, full_name, email, role, is_active from public.profiles where id = $1', [identity.id]));
  if (!profile?.is_active) throw new HttpError(403, 'This account is not active. Ask an administrator.');
  const { is_active: active, ...user } = profile;
  req.user = user;
  next();
};

const allow = (...roles) => (req, res, next) => {
  if (!roles.includes(req.user.role)) throw new HttpError(403, 'You do not have permission.');
  next();
};

module.exports = {
  authenticate,
  allow,
  adminOnly: allow('admin'),
  staff: allow('admin', 'security_guard'),
  reviewers: allow('admin', 'verifier'),
};
