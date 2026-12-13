'use strict';

// The shape of an incident as the frontend knows it, and how to search them.
// Run these with db.asUser so Row Level Security decides what is visible.
const { PAGE_SIZE, likePattern } = require('./common');

// hash_salt is intentionally absent: signed-in users cannot read it.
const SELECT = `
  select r.id, r.incident_reference,
         r.student_number_snapshot as student_number,
         r.student_name_snapshot   as student_name,
         r.category_snapshot       as category,
         i.category_id,
         r.item_name_snapshot      as item_name,
         r.item_description, r.reason, r.incident_datetime,
         r.recorded_by, public.staff_name(r.recorded_by) as recorded_by_name,
         r.status, b.registration_status as chain_status`;

const FROM = `
  from public.confiscation_records r
  join public.prohibited_items i on i.id = r.item_id
  left join public.blockchain_records b on b.incident_id = r.id`;

// The school's calendar day of an incident; $1 is always the time zone.
const LOCAL_DAY = '(r.incident_datetime at time zone $1)::date';

async function search(q, timezone, filters) {
  const params = [timezone];
  const add = (value) => `$${params.push(value)}`;
  const where = ['$1::text is not null'];
  if (filters.q) {
    const p = add(likePattern(filters.q));
    where.push(`(r.student_name_snapshot ilike ${p} or r.student_number_snapshot ilike ${p} or r.incident_reference ilike ${p})`);
  }
  if (filters.category) where.push(`i.category_id = ${add(filters.category)}`);
  if (filters.guard) where.push(`r.recorded_by = ${add(filters.guard)}`);
  if (filters.from) where.push(`${LOCAL_DAY} >= ${add(filters.from)}::date`);
  if (filters.to) where.push(`${LOCAL_DAY} <= ${add(filters.to)}::date`);
  if (filters.student_number) where.push(`r.student_number_snapshot = ${add(filters.student_number)}`);
  if (filters.finalizedOnly) where.push("r.status = 'finalized'");

  const limit = filters.limit || PAGE_SIZE;
  const offset = ((filters.page || 1) - 1) * limit;
  return q(`${SELECT}, count(*) over()::int as total ${FROM}
    where ${where.join(' and ')}
    order by r.incident_datetime desc, r.id
    limit ${add(limit)} offset ${add(offset)}`, params);
}

module.exports = { SELECT, FROM, LOCAL_DAY, search };
