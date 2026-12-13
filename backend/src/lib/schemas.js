'use strict';

// Server-side validation. The browser's checks are only a convenience.
const { z } = require('zod');

const text = (min, max) => z.string().trim().min(min).max(max).transform((s) => s.normalize('NFC'));
const optionalText = (max) => z.string().trim().max(max).nullish().transform((s) => s || null);
const studentNumber = z.string().trim().regex(/^[A-Za-z0-9-]{3,30}$/);
const role = z.enum(['security_guard', 'admin', 'verifier']);
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((s) => !Number.isNaN(Date.parse(s))
  && new Date(s).toISOString().startsWith(s));
const page = z.coerce.number().int().min(1).max(100000).default(1);

const incident = {
  student_number: studentNumber,
  student_name: text(2, 120),
  category_id: z.uuid(),
  item_name: text(2, 120),
  item_description: text(3, 2000),
  reason: text(3, 2000),
};

module.exports = {
  id: z.uuid(),
  incident: z.object(incident),
  correction: z.object({ ...incident, correction_reason: text(3, 2000) }),
  incidentQuery: z.object({
    q: z.string().trim().max(80).optional(),
    category: z.uuid().optional(),
    guard: z.uuid().optional(),
    from: day.optional(),
    to: day.optional(),
    page,
  }),
  pageQuery: z.object({ q: z.string().trim().max(80).optional(), action: z.string().max(40).optional(), page }),
  report: z.discriminatedUnion('type', [
    z.object({ type: z.enum(['daily', 'weekly', 'monthly']), date: day }),
    z.object({ type: z.literal('student'), student_number: studentNumber }),
  ]),
  student: z.object({
    student_number: studentNumber,
    full_name: text(2, 120),
    course: optionalText(120),
    year_level: z.number().int().min(1).max(6).nullish().transform((n) => n ?? null),
    section: optionalText(30),
  }),
  newCategory: z.object({ name: text(2, 80) }),
  categoryPatch: z.object({ name: text(2, 80).optional(), is_active: z.boolean().optional() })
    .refine((c) => c.name !== undefined || c.is_active !== undefined),
  newUser: z.object({
    full_name: text(2, 120),
    email: z.email().max(200).transform((s) => s.toLowerCase()),
    role,
    password: z.string().min(12).max(72),
  }),
  userPatch: z.object({ role: role.optional(), is_active: z.boolean().optional() })
    .refine((u) => u.role !== undefined || u.is_active !== undefined),
  settings: z.object({
    school_name: text(2, 120),
    guards_can_view_all: z.boolean(),
    photos_enabled: z.boolean(),
  }),
  verify: z.object({
    incident_reference: z.string().trim().toUpperCase().regex(/^BCG-\d{4}-[0-9A-F]{12}$/),
  }),
};
