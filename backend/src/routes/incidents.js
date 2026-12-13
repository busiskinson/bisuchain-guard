'use strict';

const express = require('express');
const multer = require('multer');
const schema = require('../lib/schemas');
const { HttpError } = require('../lib/errors');
const { staff, adminOnly } = require('../middleware/auth');
const { loadSettings, paged } = require('../services/common');
const { SELECT, FROM, search } = require('../services/incidents');
const { MAX_PHOTO_BYTES, savePhoto } = require('../services/photos');

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_PHOTO_BYTES, files: 1, fields: 10, fieldSize: 10 * 1024 },
}).single('photo');

module.exports = ({ db, storage, chain, registrar, sensitive }) => {
  const router = express.Router();

  router.get('/', staff, async (req, res) => {
    const filters = schema.incidentQuery.parse(req.query);
    const rows = await db.asUser(req.user.id, async (q) => search(q, (await loadSettings(q)).timezone, filters));
    res.json(paged(rows, filters.page));
  });

  async function findVisible(q, id) {
    const [row] = await q(`${SELECT}, r.photo_path, r.supersedes_id, r.correction_reason ${FROM}
      where r.id = $1`, [id]);
    if (!row) throw new HttpError(404, 'Incident not found.');
    return row;
  }

  router.get('/:id', staff, async (req, res) => {
    const id = schema.id.parse(req.params.id);
    const result = await db.asUser(req.user.id, async (q) => {
      const { photo_path: photoPath, supersedes_id: previous, ...row } = await findVisible(q, id);
      const link = 'select id, incident_reference from public.confiscation_records where ';
      const [chain] = await q(`select registration_status, record_hash, transaction_hash, block_number,
        network_name, contract_address, registered_at, error_message
        from public.blockchain_records where incident_id = $1`, [id]);
      const [supersedes] = previous ? await q(`${link} id = $1`, [previous]) : [];
      const [supersededBy] = await q(`${link} supersedes_id = $1`, [id]);
      const [last] = await q(`select result, created_at from public.verification_logs
        where incident_id = $1 order by id desc limit 1`, [id]);
      return {
        photoPath,
        body: {
          ...row, chain, supersedes: supersedes || null, superseded_by: supersededBy || null,
          last_verification: last || null,
        },
      };
    });
    const photoUrl = result.photoPath ? await storage.signedUrl(result.photoPath) : null;
    res.json({ ...result.body, photo_url: photoUrl });
  });

  // Shared by new incidents and corrections.
  async function create(req, res, data, supersedes) {
    const settings = await db.system(loadSettings);
    if (req.file && !settings.photos_enabled) throw new HttpError(400, 'Photos are turned off in Settings.');
    const photo = req.file ? await savePhoto(storage, req.file.buffer) : null;
    try {
      const saved = await db.system(async (q) => {
        const [{ id }] = await q(`select public.create_incident($1,$2,$3,$4,$5,$6,$7,null,$8,$9,$10,$11) as id`,
          [req.user.id, data.student_number, data.student_name, data.category_id, data.item_name,
            data.item_description, data.reason, photo?.path || null, photo?.sha256 || null,
            supersedes || null, data.correction_reason || null]);
        const [row] = await q('select id, incident_reference from public.confiscation_records where id = $1', [id]);
        return row;
      });
      // Do not make the guard wait for the blockchain.
      registrar.register(saved.id, req.user.id);
      res.status(201).json(saved);
    } catch (error) {
      // The record was not saved, so do not keep its photo.
      if (photo) await storage.remove(photo.path).catch(() => {});
      throw error;
    }
  }

  router.post('/', staff, sensitive, upload, (req, res) =>
    create(req, res, schema.incident.parse(req.body || {})));

  router.post('/:id/corrections', adminOnly, sensitive, upload, async (req, res) => {
    const id = schema.id.parse(req.params.id);
    const data = schema.correction.parse(req.body || {});
    await db.asUser(req.user.id, (q) => findVisible(q, id));
    await create(req, res, data, id);
  });

  router.post('/:id/retry-registration', adminOnly, sensitive, async (req, res) => {
    const id = schema.id.parse(req.params.id);
    if (!chain) throw new HttpError(503, 'The blockchain is not connected yet.');
    await db.asUser(req.user.id, (q) => findVisible(q, id));
    await registrar.register(id, req.user.id);
    const [state] = await db.system((q) => q(
      'select registration_status, error_message from public.blockchain_records where incident_id = $1', [id]));
    if (state.registration_status === 'failed') throw new HttpError(502, `Registration failed: ${state.error_message}`);
    res.json(state);
  });

  return router;
};
