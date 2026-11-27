import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import multer from 'multer';
import path from 'node:path';
import { mkdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { pool } from './db.js';

const app = express();
const PORT = process.env.PORT || 4000;
const JWT_SECRET = process.env.JWT_SECRET;
if (!JWT_SECRET) throw new Error('JWT_SECRET is required. Copy .env.example to .env and set a secret.');
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const uploadDir = path.join(__dirname, 'uploads');
await mkdir(uploadDir, { recursive: true });
app.use(cors({ origin: process.env.CLIENT_ORIGIN || 'http://localhost:5173' }));
app.use(express.json({ limit: '1mb' }));
app.use('/uploads', express.static(uploadDir, { maxAge: '1d', dotfiles: 'deny' }));

const upload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, uploadDir),
    filename: (_req, file, cb) => cb(null, `${Date.now()}-${Math.random().toString(36).slice(2)}${path.extname(file.originalname).toLowerCase()}`),
  }),
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => cb(null, ['image/jpeg', 'image/png', 'image/webp'].includes(file.mimetype)),
});
const auth = (req, res, next) => {
  const token = req.headers.authorization?.replace(/^Bearer\s+/i, '');
  if (!token) return res.status(401).json({ error: 'Sign in to continue.' });
  try { req.user = jwt.verify(token, JWT_SECRET); next(); }
  catch { return res.status(401).json({ error: 'Your session expired. Please sign in again.' }); }
};
const role = (...roles) => (req, res, next) => roles.includes(req.user.role) ? next() : res.status(403).json({ error: 'Your account does not have permission for this action.' });
const asyncRoute = fn => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
const issueTypes = ['Overflowing', 'Misuse', 'Damaged', 'Missing Bin'];
const wasteTypes = ['Recycling', 'Compost', 'General'];
const validCoordinate = (value, min, max) => Number.isFinite(Number(value)) && Number(value) >= min && Number(value) <= max;

app.get('/api/health', asyncRoute(async (_req, res) => {
  await pool.query('SELECT 1');
  res.json({ ok: true, database: 'connected' });
}));

app.post('/api/auth/login', asyncRoute(async (req, res) => {
  const email = String(req.body.email || '').trim().toLowerCase();
  const password = String(req.body.password || '');
  const { rows } = await pool.query(`SELECT u.id,u.name,u.email,u.password_hash,u.role,b.name AS block
    FROM users u LEFT JOIN campus_blocks b ON b.id=u.block_id WHERE lower(u.email)=$1`, [email]);
  if (!rows[0] || !(await bcrypt.compare(password, rows[0].password_hash))) return res.status(401).json({ error: 'Email or password is incorrect.' });
  const user = rows[0];
  const safeUser = { id: user.id, name: user.name, email: user.email, role: user.role, block: user.block };
  res.json({ token: jwt.sign(safeUser, JWT_SECRET, { expiresIn: '12h' }), user: safeUser });
}));
app.get('/api/auth/me', auth, (req, res) => res.json({ user: req.user }));

app.get('/api/blocks', auth, asyncRoute(async (_req, res) => {
  const { rows } = await pool.query('SELECT id,name FROM campus_blocks ORDER BY name');
  res.json(rows);
}));

app.get('/api/bins', auth, asyncRoute(async (_req, res) => {
  const { rows } = await pool.query(`SELECT b.id,b.name,b.waste_type AS "wasteType",b.fill_level AS "fillLevel",
    b.latitude,b.longitude,cb.id AS "blockId",cb.name AS block,b.last_collected_at AS "lastCollectedAt",b.updated_at AS "updatedAt",b.is_demo AS "isDemo"
    FROM bins b LEFT JOIN campus_blocks cb ON cb.id=b.block_id ORDER BY b.id`);
  res.json(rows);
}));
app.post('/api/bins', auth, role('admin'), asyncRoute(async (req, res) => {
  const { id, name, wasteType, blockId, latitude, longitude } = req.body;
  if (!id || !name || !wasteTypes.includes(wasteType) || !validCoordinate(latitude, -90, 90) || !validCoordinate(longitude, -180, 180)) return res.status(400).json({ error: 'Enter a bin ID, name, waste type, and valid coordinates.' });
  const { rows } = await pool.query(`INSERT INTO bins(id,name,waste_type,block_id,latitude,longitude)
    VALUES($1,$2,$3,$4,$5,$6) RETURNING *`, [String(id).trim(), String(name).trim(), wasteType, blockId || null, Number(latitude), Number(longitude)]);
  res.status(201).json(rows[0]);
}));
app.patch('/api/bins/:id', auth, role('admin'), asyncRoute(async (req, res) => {
  const { fillLevel, wasteType, latitude, longitude, blockId } = req.body;
  if (fillLevel !== undefined && (!Number.isInteger(Number(fillLevel)) || Number(fillLevel) < 0 || Number(fillLevel) > 100)) return res.status(400).json({ error: 'Fill level must be between 0 and 100.' });
  if (wasteType !== undefined && !wasteTypes.includes(wasteType)) return res.status(400).json({ error: 'Choose a valid waste type.' });
  if (latitude !== undefined && !validCoordinate(latitude, -90, 90)) return res.status(400).json({ error: 'Latitude is not valid.' });
  if (longitude !== undefined && !validCoordinate(longitude, -180, 180)) return res.status(400).json({ error: 'Longitude is not valid.' });
  const { rows } = await pool.query(`UPDATE bins SET fill_level=COALESCE($2,fill_level),waste_type=COALESCE($3,waste_type),
    latitude=COALESCE($4,latitude),longitude=COALESCE($5,longitude),block_id=COALESCE($6,block_id),
    is_demo=CASE WHEN $2 IS NOT NULL THEN FALSE ELSE is_demo END,updated_at=NOW()
    WHERE id=$1 RETURNING id,name,waste_type AS "wasteType",fill_level AS "fillLevel",latitude,longitude,block_id AS "blockId",updated_at AS "updatedAt",is_demo AS "isDemo"`,
  [req.params.id, fillLevel === undefined ? null : Number(fillLevel), wasteType || null, latitude === undefined ? null : Number(latitude), longitude === undefined ? null : Number(longitude), blockId || null]);
  if (!rows[0]) return res.status(404).json({ error: 'Bin not found.' });
  res.json(rows[0]);
}));

app.post('/api/reports', auth, upload.single('photo'), asyncRoute(async (req, res) => {
  const { binId = '', type, note = '', blockId = '', latitude = '', longitude = '', locationLabel = '' } = req.body;
  if (!issueTypes.includes(type)) return res.status(400).json({ error: 'Choose a valid issue type.' });
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    let bin = null;
    if (binId) {
      const found = await client.query('SELECT id,name,waste_type,block_id,latitude,longitude,fill_level FROM bins WHERE id=$1', [binId]);
      if (!found.rows[0]) { await client.query('ROLLBACK'); return res.status(400).json({ error: 'Selected bin could not be found.' }); }
      bin = found.rows[0];
    }
    const lat = latitude !== '' ? Number(latitude) : bin?.latitude;
    const lng = longitude !== '' ? Number(longitude) : bin?.longitude;
    if ((lat !== undefined || lng !== undefined) && (!validCoordinate(lat, -90, 90) || !validCoordinate(lng, -180, 180))) { await client.query('ROLLBACK'); return res.status(400).json({ error: 'Enter a valid map location.' }); }
    if (!bin && (!blockId || lat === undefined || lng === undefined)) { await client.query('ROLLBACK'); return res.status(400).json({ error: 'For a missing bin, choose a block and share its location.' }); }
    const actualBlockId = blockId ? Number(blockId) : bin?.block_id;
    const label = String(locationLabel || bin?.name || '').trim();
    const priority = type === 'Overflowing' || (bin && bin.fill_level >= 90) ? 'High' : type === 'Damaged' ? 'Normal' : 'Normal';
    const photoUrl = req.file ? `/uploads/${req.file.filename}` : null;
    const created = await client.query(`INSERT INTO reports(bin_id,reporter_id,issue_type,note,block_id,location_label,
      reported_latitude,reported_longitude,photo_url,priority,is_demo)
      VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,FALSE)
      RETURNING id,bin_id AS "binId",issue_type AS type,note,status,created_at AS "createdAt",priority`,
    [bin?.id || null, req.user.id, type, String(note).slice(0, 1000), actualBlockId || null, label,
      lat ?? null, lng ?? null, photoUrl, priority]);
    await client.query(`INSERT INTO report_status_history(report_id,previous_status,new_status,changed_by,note)
      VALUES($1,NULL,'Open',$2,'Report submitted')`, [created.rows[0].id, req.user.id]);
    if (type === 'Overflowing' && bin) await client.query('UPDATE bins SET fill_level=GREATEST(fill_level,96),is_demo=FALSE,updated_at=NOW() WHERE id=$1', [bin.id]);
    await client.query('COMMIT');
    res.status(201).json({ ...created.rows[0], reference: `R-${String(created.rows[0].id).padStart(4, '0')}` });
  } catch (error) { await client.query('ROLLBACK'); throw error; }
  finally { client.release(); }
}));

app.get('/api/reports', auth, asyncRoute(async (req, res) => {
  const studentOnly = req.user.role === 'student';
  const { rows } = await pool.query(`SELECT r.id,r.bin_id AS "binId",r.issue_type AS type,r.note,r.status,r.created_at AS "createdAt",
    r.scheduled_at AS "scheduledAt",r.completed_at AS "completedAt",r.priority,r.location_label AS "locationLabel",
    r.reported_latitude AS latitude,r.reported_longitude AS longitude,r.photo_url AS "photoUrl",r.completed_kg AS "completedKg",
    r.completion_note AS "completionNote",r.block_id AS "blockId",r.is_demo AS "isDemo",COALESCE(cb.name,bcb.name,r.location_label,'Unspecified location') AS block,
    COALESCE(b.name,r.location_label,'Missing bin') AS "binName",b.waste_type AS "wasteType",u.name AS reporter,assignee.name AS "assignedTo"
    FROM reports r LEFT JOIN bins b ON b.id=r.bin_id LEFT JOIN campus_blocks cb ON cb.id=r.block_id
    LEFT JOIN campus_blocks bcb ON bcb.id=b.block_id LEFT JOIN users u ON u.id=r.reporter_id LEFT JOIN users assignee ON assignee.id=r.assigned_to
    WHERE ($1::boolean=FALSE OR r.reporter_id=$2)
    ORDER BY CASE r.status WHEN 'Open' THEN 0 WHEN 'Scheduled' THEN 1 ELSE 2 END,r.created_at DESC`, [studentOnly, req.user.id]);
  res.json(rows);
}));
app.get('/api/reports/:id/history', auth, asyncRoute(async (req, res) => {
  const ownership = req.user.role === 'student' ? 'AND r.reporter_id=$2' : '';
  const params = req.user.role === 'student' ? [req.params.id, req.user.id] : [req.params.id];
  const { rows } = await pool.query(`SELECT h.previous_status AS "previousStatus",h.new_status AS "newStatus",h.note,
    h.changed_at AS "changedAt",u.name AS "changedBy" FROM report_status_history h
    JOIN reports r ON r.id=h.report_id LEFT JOIN users u ON u.id=h.changed_by WHERE h.report_id=$1 ${ownership} ORDER BY h.changed_at`, params);
  res.json(rows);
}));

app.patch('/api/reports/:id/status', auth, role('housekeeping', 'admin'), asyncRoute(async (req, res) => {
  const { status, scheduledAt, collectedKg, completionNote = '', wasteType } = req.body;
  if (!['Scheduled', 'Completed'].includes(status)) return res.status(400).json({ error: 'Choose Scheduled or Completed.' });
  if (status === 'Scheduled' && (!scheduledAt || !Number.isFinite(Date.parse(scheduledAt)))) return res.status(400).json({ error: 'Choose a valid collection date and time.' });
  if (status === 'Completed' && (!Number.isFinite(Number(collectedKg)) || Number(collectedKg) < 0 || Number(collectedKg) > 100000)) return res.status(400).json({ error: 'Enter a valid collected quantity in kg.' });
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const found = await client.query(`SELECT r.id,r.bin_id,r.block_id,r.status,b.waste_type FROM reports r LEFT JOIN bins b ON b.id=r.bin_id WHERE r.id=$1 FOR UPDATE OF r`, [req.params.id]);
    if (!found.rows[0]) { await client.query('ROLLBACK'); return res.status(404).json({ error: 'Report not found.' }); }
    const report = found.rows[0];
    if (report.status === 'Completed') { await client.query('ROLLBACK'); return res.status(409).json({ error: 'This report is already completed.' }); }
    if (status === 'Completed' && report.status !== 'Scheduled') { await client.query('ROLLBACK'); return res.status(409).json({ error: 'Schedule the collection before marking it completed.' }); }
    if (status === 'Scheduled') {
      await client.query(`UPDATE reports SET status='Scheduled',scheduled_at=$2,assigned_to=$3,status_updated_at=NOW() WHERE id=$1`, [report.id, new Date(scheduledAt).toISOString(), req.user.id]);
      await client.query(`INSERT INTO report_status_history(report_id,previous_status,new_status,changed_by,note)
        VALUES($1,$2,'Scheduled',$3,'Collection scheduled')`, [report.id, report.status, req.user.id]);
    } else {
      const kg = Number(Number(collectedKg).toFixed(2));
      const finalWasteType = report.waste_type || wasteType;
      if (!wasteTypes.includes(finalWasteType)) { await client.query('ROLLBACK'); return res.status(400).json({ error: 'Choose the collected waste category.' }); }
      await client.query(`UPDATE reports SET status='Completed',completed_at=NOW(),completed_kg=$2,completion_note=$3,
        assigned_to=COALESCE(assigned_to,$4),status_updated_at=NOW() WHERE id=$1`, [report.id, kg, String(completionNote).slice(0, 1000), req.user.id]);
      if (report.bin_id) await client.query('UPDATE bins SET fill_level=0,is_demo=FALSE,last_collected_at=NOW(),updated_at=NOW() WHERE id=$1', [report.bin_id]);
      await client.query(`INSERT INTO collections(bin_id,block_id,staff_id,collected_at,waste_type,quantity_kg,
        recycling_kg,compost_kg,general_kg,completion_note,is_demo)
        VALUES($1,$2,$3,NOW(),$4,$5,$6,$7,$8,$9,FALSE)`, [report.bin_id, report.block_id, req.user.id, finalWasteType, kg,
        finalWasteType === 'Recycling' ? kg : 0, finalWasteType === 'Compost' ? kg : 0, finalWasteType === 'General' ? kg : 0,
        String(completionNote).slice(0, 1000)]);
      await client.query(`INSERT INTO report_status_history(report_id,previous_status,new_status,changed_by,note)
        VALUES($1,'Scheduled','Completed',$2,$3)`, [report.id, req.user.id, completionNote ? String(completionNote).slice(0, 1000) : `${kg} kg collected`]);
    }
    await client.query('COMMIT');
    res.json({ ok: true, status });
  } catch (error) { await client.query('ROLLBACK'); throw error; }
  finally { client.release(); }
}));

app.get('/api/summary', auth, asyncRoute(async (_req, res) => {
  const { rows: real } = await pool.query(`SELECT COUNT(*)::int AS count FROM collections
    WHERE is_demo=FALSE AND collected_at>=date_trunc('month',NOW())`);
  const demo = Number(real[0].count) === 0;
  const [totals, weekly, monthly, leaders] = await Promise.all([
    pool.query(`SELECT (SELECT COUNT(*)::int FROM bins) AS bins,
      (SELECT COUNT(*)::int FROM bins WHERE fill_level>=90) AS attention,
      (SELECT COUNT(*)::int FROM reports WHERE status='Open') AS open,
      (SELECT COUNT(*)::int FROM reports WHERE status='Scheduled') AS scheduled,
      (SELECT COUNT(*)::int FROM collections WHERE collected_at::date=CURRENT_DATE AND is_demo=$1) AS collections_today,
      COALESCE((SELECT SUM(quantity_kg) FROM collections WHERE collected_at>=date_trunc('week',NOW()) AND is_demo=$1),0)::numeric AS weekly_kg,
      COALESCE((SELECT SUM(quantity_kg) FROM collections WHERE collected_at>=date_trunc('month',NOW()) AND is_demo=$1),0)::numeric AS monthly_kg,
      COALESCE((SELECT SUM(quantity_kg) FROM collections WHERE collected_at>=date_trunc('month',NOW()) AND waste_type='Recycling' AND is_demo=$1),0)::numeric AS monthly_recycling`, [demo]),
    pool.query(`SELECT to_char(d.day,'Dy') AS day,
      COALESCE(SUM(c.quantity_kg) FILTER(WHERE c.waste_type='Recycling'),0)::numeric AS recycling,
      COALESCE(SUM(c.quantity_kg) FILTER(WHERE c.waste_type='Compost'),0)::numeric AS compost,
      COALESCE(SUM(c.quantity_kg) FILTER(WHERE c.waste_type='General'),0)::numeric AS general
      FROM generate_series(date_trunc('week',NOW()),date_trunc('week',NOW())+interval '6 days',interval '1 day') d(day)
      LEFT JOIN collections c ON c.collected_at::date=d.day::date AND c.is_demo=$1 GROUP BY d.day ORDER BY d.day`, [demo]),
    pool.query(`SELECT to_char(d.week,'Mon DD') AS week,
      COALESCE(SUM(c.quantity_kg) FILTER(WHERE c.waste_type='Recycling'),0)::numeric AS recycling,
      COALESCE(SUM(c.quantity_kg) FILTER(WHERE c.waste_type='Compost'),0)::numeric AS compost,
      COALESCE(SUM(c.quantity_kg) FILTER(WHERE c.waste_type='General'),0)::numeric AS general
      FROM generate_series(date_trunc('week',NOW())-interval '3 weeks',date_trunc('week',NOW()),interval '1 week') d(week)
      LEFT JOIN collections c ON c.collected_at>=d.week AND c.collected_at<d.week+interval '1 week' AND c.is_demo=$1
      GROUP BY d.week ORDER BY d.week`, [demo]),
    pool.query(`SELECT cb.name AS block,COALESCE(SUM(c.quantity_kg) FILTER(WHERE c.waste_type='Recycling'),0)::numeric AS score
      FROM campus_blocks cb LEFT JOIN collections c ON c.block_id=cb.id AND c.collected_at>=date_trunc('month',NOW()) AND c.is_demo=$1
      GROUP BY cb.id,cb.name ORDER BY score DESC,cb.name LIMIT 4`, [demo]),
  ]);
  res.json({ demo, stats: totals.rows[0], weekly: weekly.rows, monthly: monthly.rows, leaders: leaders.rows });
}));

app.get('/api/leaderboard', auth, asyncRoute(async (req, res) => {
  const period = ['week', 'month', 'year'].includes(req.query.period) ? req.query.period : 'month';
  const real = await pool.query(`SELECT COUNT(*)::int AS count FROM collections WHERE is_demo=FALSE AND collected_at>=date_trunc($1,NOW())`, [period]);
  const demo = Number(real.rows[0].count) === 0;
  const { rows } = await pool.query(`SELECT cb.id AS "blockId",cb.name AS block,COALESCE(SUM(c.quantity_kg) FILTER(WHERE c.waste_type='Recycling'),0)::numeric AS kg,
    COUNT(c.id)::int AS collections FROM campus_blocks cb LEFT JOIN collections c ON c.block_id=cb.id
    AND c.collected_at>=date_trunc($1,NOW()) AND c.is_demo=$2
    GROUP BY cb.id,cb.name ORDER BY kg DESC,collections DESC,cb.name`, [period, demo]);
  res.json({ period, demo, rows });
}));

app.get('/api/analytics', auth, role('housekeeping', 'admin'), asyncRoute(async (req, res) => {
  const days = Number(req.query.days);
  const intervalDays = [7, 30, 90].includes(days) ? days : 30;
  const real = await pool.query(`SELECT COUNT(*)::int AS count FROM collections WHERE is_demo=FALSE AND collected_at>=NOW()-($1::text||' days')::interval`, [intervalDays]);
  const demo = Number(real.rows[0].count) === 0;
  const [trend, mix, fill, issues, blocks] = await Promise.all([
    pool.query(`SELECT to_char(d.day,'Mon DD') AS label,COALESCE(SUM(c.quantity_kg) FILTER(WHERE c.waste_type='Recycling'),0)::numeric AS recycling,
      COALESCE(SUM(c.quantity_kg) FILTER(WHERE c.waste_type='Compost'),0)::numeric AS compost,
      COALESCE(SUM(c.quantity_kg) FILTER(WHERE c.waste_type='General'),0)::numeric AS general
      FROM generate_series(date_trunc('day',NOW())-($1::text||' days')::interval,date_trunc('day',NOW()),interval '1 day') d(day)
      LEFT JOIN collections c ON c.collected_at::date=d.day::date AND c.is_demo=$2 GROUP BY d.day ORDER BY d.day`, [intervalDays - 1, demo]),
    pool.query(`SELECT waste_type AS type,COALESCE(SUM(quantity_kg),0)::numeric AS kg FROM collections
      WHERE collected_at>=NOW()-($1::text||' days')::interval AND is_demo=$2 GROUP BY waste_type`, [intervalDays, demo]),
    pool.query(`SELECT CASE WHEN fill_level>=90 THEN 'Critical' WHEN fill_level>=70 THEN 'Almost full' ELSE 'Normal' END AS status,COUNT(*)::int AS count
      FROM bins GROUP BY 1 ORDER BY 1`),
    pool.query(`SELECT issue_type AS type,COUNT(*)::int AS count FROM reports WHERE created_at>=NOW()-($1::text||' days')::interval AND is_demo=$2 GROUP BY issue_type`, [intervalDays, demo]),
    pool.query(`SELECT cb.name AS block,COALESCE(SUM(c.quantity_kg) FILTER(WHERE c.waste_type='Recycling'),0)::numeric AS kg
      FROM campus_blocks cb LEFT JOIN collections c ON c.block_id=cb.id AND c.collected_at>=NOW()-($1::text||' days')::interval AND c.is_demo=$2
      GROUP BY cb.id,cb.name ORDER BY kg DESC,cb.name`, [intervalDays, demo]),
  ]);
  const metrics = await pool.query(`SELECT COUNT(*) FILTER(WHERE status='Completed')::int AS completed,
    COUNT(*)::int AS total,COALESCE(AVG(EXTRACT(EPOCH FROM (scheduled_at-created_at))/60) FILTER(WHERE scheduled_at IS NOT NULL),0)::numeric AS avg_schedule_minutes
    FROM reports WHERE created_at>=NOW()-($1::text||' days')::interval`, [intervalDays]);
  const total = Number(metrics.rows[0].total);
  res.json({ days: intervalDays, demo, trend: trend.rows, mix: mix.rows, fill: fill.rows, issues: issues.rows, blocks: blocks.rows,
    metrics: { ...metrics.rows[0], completionRate: total ? Number(metrics.rows[0].completed) / total * 100 : 0 } });
}));

app.get('/api/admin/users', auth, role('admin'), asyncRoute(async (_req, res) => {
  const { rows } = await pool.query(`SELECT u.id,u.name,u.email,u.role,cb.name AS block,u.created_at AS "createdAt"
    FROM users u LEFT JOIN campus_blocks cb ON cb.id=u.block_id ORDER BY u.name`);
  res.json(rows);
}));
app.patch('/api/admin/users/:id/role', auth, role('admin'), asyncRoute(async (req, res) => {
  if (!['student', 'housekeeping', 'admin'].includes(req.body.role)) return res.status(400).json({ error: 'Choose a valid role.' });
  if (Number(req.params.id) === req.user.id && req.body.role !== 'admin') return res.status(400).json({ error: 'You cannot remove your own administrator access.' });
  const { rows } = await pool.query('UPDATE users SET role=$2 WHERE id=$1 RETURNING id,name,email,role', [req.params.id, req.body.role]);
  if (!rows[0]) return res.status(404).json({ error: 'User not found.' });
  res.json(rows[0]);
}));

// ── Serve React frontend in production ──────────────────────────────────────
const distPath = path.join(__dirname, '..', 'dist');
if (existsSync(distPath)) {
  app.use(express.static(distPath));
  app.get('*', (_req, res) => res.sendFile(path.join(distPath, 'index.html')));
}

app.use((err, _req, res, _next) => {
  console.error(err);
  if (err instanceof multer.MulterError) return res.status(400).json({ error: err.code === 'LIMIT_FILE_SIZE' ? 'Photo must be 5 MB or smaller.' : 'Photo upload failed.' });
  res.status(500).json({ error: 'Something went wrong. Please try again.' });
});
app.listen(PORT, '0.0.0.0', () => console.log(`CampusLoop API listening on http://0.0.0.0:${PORT}`));
