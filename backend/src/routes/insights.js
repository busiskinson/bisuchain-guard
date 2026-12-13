'use strict';

// Dashboard, reports, verification, blockchain list and audit trail.
const express = require('express');
const schema = require('../lib/schemas');
const { staff, adminOnly, reviewers } = require('../middleware/auth');
const { PAGE_SIZE, audit, loadSettings, paged } = require('../services/common');
const { LOCAL_DAY, search } = require('../services/incidents');
const { verifyRecord } = require('../services/verification');

const REPORT_LIMIT = 5000;
const PERIOD = { daily: 'day', weekly: 'week', monthly: 'month' };

const countBy = (rows, keys) => Object.fromEntries(
  keys.map((key) => [key, rows.find((r) => r.key === key)?.count || 0]));

module.exports = ({ db, storage, chain, sensitive }) => {
  const router = express.Router();

  router.get('/dashboard', staff, async (req, res) => {
    const body = await db.asUser(req.user.id, async (q) => {
      const { timezone } = await loadSettings(q);
      const active = "from public.confiscation_records r where r.status = 'finalized'";
      const today = '(now() at time zone $1)::date';
      const [totals] = await q(`select count(*)::int as all,
        count(*) filter (where ${LOCAL_DAY} = ${today})::int as today,
        count(*) filter (where ${LOCAL_DAY} >= date_trunc('week', ${today}::timestamp)::date)::int as week,
        count(*) filter (where ${LOCAL_DAY} >= date_trunc('month', ${today}::timestamp)::date)::int as month
        ${active}`, [timezone]);
      const trend = await q(`
        select to_char(d.day, 'YYYY-MM-DD') as date, count(r.id)::int as count
        from generate_series(${today} - 13, ${today}, interval '1 day') as d(day)
        left join public.confiscation_records r
          on r.status = 'finalized' and ${LOCAL_DAY} = d.day::date
        group by d.day order by d.day`, [timezone]);
      const top = await q(`select r.category_snapshot as name, count(*)::int as count ${active}
        group by 1 order by 2 desc, 1 limit 5`);
      const recent = await search(q, timezone, { finalizedOnly: true, limit: 5 });
      const chain = await q(`select b.registration_status::text as key, count(*)::int as count
        from public.blockchain_records b join public.confiscation_records r on r.id = b.incident_id
        where r.status = 'finalized' group by 1`);
      const checks = await q('select result::text as key, count(*)::int as count from public.verification_logs group by 1');
      return {
        totals,
        trend,
        top_categories: top,
        recent: paged(recent, 1).items,
        chain: countBy(chain, ['confirmed', 'submitted', 'pending', 'failed']),
        verification: countBy(checks, ['VERIFIED', 'INTEGRITY_MISMATCH', 'NOT_REGISTERED', 'VERIFICATION_ERROR']),
      };
    });
    res.json(body);
  });

  router.get('/reports', adminOnly, async (req, res) => {
    const input = schema.report.parse(req.query);
    const body = await db.asUser(req.user.id, async (q) => {
      const { timezone } = await loadSettings(q);
      let range = {};
      if (input.type !== 'student') {
        // PERIOD values are fixed words, never user input.
        const unit = PERIOD[input.type];
        [range] = await q(`select to_char(start, 'YYYY-MM-DD') as from,
          to_char(start + interval '1 ${unit}' - interval '1 day', 'YYYY-MM-DD') as to
          from (select date_trunc('${unit}', $1::date::timestamp) as start) s`, [input.date]);
      }
      const rows = await search(q, timezone, {
        ...range, student_number: input.student_number, finalizedOnly: true, limit: REPORT_LIMIT,
      });
      const { items, total } = paged(rows, 1);
      const counts = {};
      for (const r of items) counts[r.category] = (counts[r.category] || 0) + 1;
      const stats = Object.entries(counts).map(([name, count]) => ({ name, count }))
        .sort((a, b) => b.count - a.count);
      return { ...range, items, total, stats };
    });
    await db.system((q) => audit(q, req.user.id, 'REPORT_GENERATED', { ...input }));
    res.json(body);
  });

  router.post('/verify', reviewers, sensitive, async (req, res) => {
    const { incident_reference: reference } = schema.verify.parse(req.body || {});
    const [record] = await db.system((q) => q(`select r.*, r.category_snapshot as category,
      b.transaction_hash, b.block_number, b.network_name, b.registered_at
      from public.confiscation_records r join public.blockchain_records b on b.incident_id = r.id
      where r.incident_reference = $1`, [reference]));

    const outcome = await verifyRecord({ chain, storage }, reference, record);

    await db.system(async (q) => {
      await q(`insert into public.verification_logs
        (incident_id, incident_reference, result, computed_hash, chain_hash, performed_by)
        values ($1, $2, $3, $4, $5, $6)`, [record?.id || null, reference, outcome.result,
        outcome.computed_hash, outcome.chain_hash, req.user.id]);
      await audit(q, req.user.id, 'VERIFICATION',
        { incident_reference: reference, result: outcome.result }, record?.id || null);
    });

    res.json({
      ...outcome,
      incident_reference: reference,
      message: outcome.message || (record ? undefined : 'No record has this reference ID.'),
      transaction_hash: record?.transaction_hash || null,
      block_number: record?.block_number || null,
      network_name: record?.network_name || null,
      checked_at: new Date().toISOString(),
      // Verifiers see only these three details of the record.
      permitted: record
        ? { category: record.category, incident_datetime: record.incident_datetime, status: record.status }
        : null,
    });
  });

  // Verifiers cannot read records directly; return only these columns.
  router.get('/blockchain', reviewers, async (req, res) => {
    const { page } = schema.pageQuery.parse(req.query);
    const rows = await db.system((q) => q(`select b.id, r.incident_reference, b.registration_status,
      b.transaction_hash, b.block_number, b.registered_at, count(*) over()::int as total
      from public.blockchain_records b join public.confiscation_records r on r.id = b.incident_id
      order by b.created_at desc, b.id limit $1 offset $2`, [PAGE_SIZE, (page - 1) * PAGE_SIZE]));
    res.json(paged(rows, page));
  });

  router.get('/audit', adminOnly, async (req, res) => {
    const { page, action } = schema.pageQuery.parse(req.query);
    const rows = await db.asUser(req.user.id, (q) => q(`select a.id, public.staff_name(a.user_id) as user_name,
      a.action, a.details, a.created_at, count(*) over()::int as total
      from public.audit_logs a where ($1::text is null or a.action = $1)
      order by a.id desc limit $2 offset $3`, [action || null, PAGE_SIZE, (page - 1) * PAGE_SIZE]));
    res.json(paged(rows, page));
  });

  return router;
};
