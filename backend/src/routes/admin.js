'use strict';

// Students, categories, accounts and settings.
const express = require('express');
const schema = require('../lib/schemas');
const { HttpError } = require('../lib/errors');
const { staff, adminOnly } = require('../middleware/auth');
const { PAGE_SIZE, audit, loadSettings, paged, likePattern } = require('../services/common');

const STUDENT_COLUMNS = ['student_number', 'full_name', 'course', 'year_level', 'section'];

module.exports = ({ db, auth, sensitive }) => {
  const router = express.Router();

  router.get('/students/lookup', staff, async (req, res) => {
    const number = String(req.query.number || '').trim().slice(0, 30);
    const [row] = await db.asUser(req.user.id, (q) =>
      q('select full_name from public.students where student_number = $1', [number]));
    res.json({ full_name: row?.full_name || null });
  });

  router.get('/students', adminOnly, async (req, res) => {
    const { page, q: term } = schema.pageQuery.parse(req.query);
    const rows = await db.asUser(req.user.id, (q) => q(`select id, student_number, full_name, course,
      year_level, section, count(*) over()::int as total from public.students
      where $1::text is null or full_name ilike $1 or student_number ilike $1
      order by student_number limit $2 offset $3`,
    [term ? likePattern(term) : null, PAGE_SIZE, (page - 1) * PAGE_SIZE]));
    res.json(paged(rows, page));
  });

  router.post('/students', adminOnly, async (req, res) => {
    const student = schema.student.parse(req.body);
    await db.system(async (q) => {
      await q(`insert into public.students (${STUDENT_COLUMNS.join(', ')}) values ($1,$2,$3,$4,$5)`,
        STUDENT_COLUMNS.map((c) => student[c]));
      await audit(q, req.user.id, 'STUDENT_CREATED', { student_number: student.student_number });
    });
    res.status(201).json({ ok: true });
  });

  router.put('/students/:id', adminOnly, async (req, res) => {
    const id = schema.id.parse(req.params.id);
    const student = schema.student.parse(req.body);
    await db.system(async (q) => {
      const rows = await q(`update public.students set
        ${STUDENT_COLUMNS.map((c, i) => `${c} = $${i + 2}`).join(', ')} where id = $1 returning id`,
      [id, ...STUDENT_COLUMNS.map((c) => student[c])]);
      if (!rows.length) throw new HttpError(404, 'Student not found.');
      await audit(q, req.user.id, 'STUDENT_UPDATED', { student_number: student.student_number });
    });
    res.json({ ok: true });
  });

  router.get('/categories', async (req, res) => {
    res.json(await db.asUser(req.user.id, (q) =>
      q('select id, name, description, is_active from public.item_categories order by name')));
  });

  router.post('/categories', adminOnly, async (req, res) => {
    const { name } = schema.newCategory.parse(req.body);
    await db.system(async (q) => {
      await q('insert into public.item_categories (name) values ($1)', [name]);
      await audit(q, req.user.id, 'CATEGORY_SAVED', { name });
    });
    res.status(201).json({ ok: true });
  });

  router.put('/categories/:id', adminOnly, async (req, res) => {
    const id = schema.id.parse(req.params.id);
    const change = schema.categoryPatch.parse(req.body);
    await db.system(async (q) => {
      const rows = await q(`update public.item_categories
        set name = coalesce($2, name), is_active = coalesce($3, is_active)
        where id = $1 returning name, is_active`, [id, change.name ?? null, change.is_active ?? null]);
      if (!rows.length) throw new HttpError(404, 'Category not found.');
      await audit(q, req.user.id, 'CATEGORY_SAVED', rows[0]);
    });
    res.json({ ok: true });
  });

  router.get('/guards', adminOnly, async (req, res) => {
    res.json(await db.asUser(req.user.id, (q) =>
      q("select id, full_name from public.profiles where role = 'security_guard' order by full_name")));
  });

  router.get('/users', adminOnly, async (req, res) => {
    res.json(await db.asUser(req.user.id, (q) =>
      q('select id, full_name, email, role, is_active from public.profiles order by full_name')));
  });

  router.post('/users', adminOnly, sensitive, async (req, res) => {
    const account = schema.newUser.parse(req.body);
    const id = await auth.createUser(account);
    try {
      await db.system(async (q) => {
        await q('update public.profiles set full_name = $2, role = $3, is_active = true where id = $1',
          [id, account.full_name, account.role]);
        await audit(q, req.user.id, 'USER_SAVED', { email: account.email, role: account.role });
      });
    } catch (error) {
      await auth.deleteUser(id).catch(() => {});
      throw error;
    }
    res.status(201).json({ ok: true });
  });

  router.patch('/users/:id', adminOnly, sensitive, async (req, res) => {
    const id = schema.id.parse(req.params.id);
    const change = schema.userPatch.parse(req.body);
    // Also guarantees at least one administrator always remains.
    if (id === req.user.id) throw new HttpError(400, 'You cannot change your own role or status.');
    await db.system(async (q) => {
      const rows = await q(`update public.profiles
        set role = coalesce($2::public.app_role, role), is_active = coalesce($3, is_active)
        where id = $1 returning email, role, is_active`, [id, change.role ?? null, change.is_active ?? null]);
      if (!rows.length) throw new HttpError(404, 'Account not found.');
      await audit(q, req.user.id, 'USER_SAVED', rows[0]);
    });
    res.json({ ok: true });
  });

  router.get('/settings', async (req, res) => {
    res.json(await db.asUser(req.user.id, loadSettings));
  });

  router.put('/settings', adminOnly, async (req, res) => {
    const settings = schema.settings.parse(req.body);
    const saved = await db.system(async (q) => {
      for (const [key, value] of Object.entries(settings)) {
        await q('update public.app_settings set value = $2::jsonb where key = $1', [key, JSON.stringify(value)]);
      }
      await audit(q, req.user.id, 'SETTINGS_UPDATED', settings);
      return loadSettings(q);
    });
    res.json(saved);
  });

  return router;
};
