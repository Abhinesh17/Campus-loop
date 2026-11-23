import 'dotenv/config';
import { readFile } from 'node:fs/promises';
import bcrypt from 'bcryptjs';
import { pool } from './db.js';

const schema = await readFile(new URL('./schema.sql', import.meta.url), 'utf8');
await pool.query(schema);
const client = await pool.connect();
try {
  await client.query('BEGIN');

  // LPU Campus blocks
  const blockNames = [
    'Uni Mall',
    'Block 14',
    'Division of Student Affairs',
    'Department of Education',
    'Central Library',
    'Baldev Raj Mittal Unipolis',
    'Uni Hospital',
    'Engineering Block 34',
    'Campus Green & Lawn',
    'Boys Hostel 1',
    'Girls Hostel',
    'City Centre Commercial Area'
  ];
  for (const name of blockNames) {
    await client.query('INSERT INTO campus_blocks(name) VALUES($1) ON CONFLICT(name) DO NOTHING', [name]);
  }

  // Demo accounts at LPU
  const accounts = [
    ['Jordan Davis', 'admin@campusloop.demo', 'admin123', 'admin', 'Uni Mall'],
    ['Sam Lee', 'housekeeping@campusloop.demo', 'clean123', 'housekeeping', 'Block 14'],
    ['Alex Kim', 'student@campusloop.demo', 'student123', 'student', 'Division of Student Affairs']
  ];
  for (const [name, email, password, role, block] of accounts) {
    const hash = await bcrypt.hash(password, 10);
    await client.query(
      `INSERT INTO users(name,email,password_hash,role,block_id)
       VALUES($1,$2,$3,$4,(SELECT id FROM campus_blocks WHERE name=$5))
       ON CONFLICT(email) DO UPDATE SET block_id=(SELECT id FROM campus_blocks WHERE name=$5)`,
      [name, email, hash, role, block]
    );
  }

  // Clear previous records in foreign-key order
  await client.query('DELETE FROM report_status_history');
  await client.query('DELETE FROM reports');
  await client.query('DELETE FROM collections');
  await client.query('DELETE FROM bins');

  // Realistic sample bins located in Lovely Professional University (LPU)
  // Coordinates match the Uni Mall, Block 14, DSA, and Department of Education area
  const bins = [
    ['B-01', 'Uni Mall — Front Plaza Entrance', 'Recycling', 35, 31.25575, 75.70395, 'Uni Mall'],
    ['B-02', 'Uni Mall — Food Court & Cafeteria', 'Compost', 92, 31.25590, 75.70425, 'Uni Mall'],
    ['B-03', 'Uni Mall — North Roundabout Circle', 'General', 45, 31.25615, 75.70495, 'Uni Mall'],
    ['B-04', 'Block 14 — Main Lobby & Entry', 'Recycling', 42, 31.25225, 75.70415, 'Block 14'],
    ['B-05', 'Block 14 — Computer Labs Wing', 'General', 78, 31.25205, 75.70380, 'Block 14'],
    ['B-06', 'Block 14 — South Courtyard', 'Compost', 28, 31.25175, 75.70435, 'Block 14'],
    ['B-07', 'DSA — Student Helpdesk Foyer', 'Recycling', 96, 31.25325, 75.70430, 'Division of Student Affairs'],
    ['B-08', 'DSA — Activity Walkway & Portico', 'General', 64, 31.25295, 75.70460, 'Division of Student Affairs'],
    ['B-09', 'Dept of Education — Main Porch', 'General', 32, 31.25390, 75.70050, 'Department of Education'],
    ['B-10', 'Dept of Education — Academic Lawn', 'Compost', 55, 31.25355, 75.70085, 'Department of Education'],
    ['B-11', 'City Centre Sapror — Commercial Complex', 'Recycling', 85, 31.25475, 75.70270, 'City Centre Commercial Area'],
    ['B-12', 'Central Library — Atrium & Reading Area', 'Recycling', 68, 31.25460, 75.70540, 'Central Library'],
    ['B-13', 'Unipolis Open Amphitheatre', 'General', 94, 31.25510, 75.70590, 'Baldev Raj Mittal Unipolis'],
    ['B-14', 'Uni Hospital — OPD Entrance Gate', 'General', 20, 31.25680, 75.70640, 'Uni Hospital']
  ];

  for (const [id, name, type, fill, lat, lng, block] of bins) {
    await client.query(
      `INSERT INTO bins(id,name,waste_type,fill_level,latitude,longitude,block_id,is_demo)
       VALUES($1,$2,$3,$4,$5,$6,(SELECT id FROM campus_blocks WHERE name=$7),TRUE)
       ON CONFLICT(id) DO UPDATE SET
         name=EXCLUDED.name,waste_type=EXCLUDED.waste_type,fill_level=EXCLUDED.fill_level,
         latitude=EXCLUDED.latitude,longitude=EXCLUDED.longitude,block_id=EXCLUDED.block_id,
         is_demo=TRUE,updated_at=NOW()`,
      [id, name, type, fill, lat, lng, block]
    );
  }

  const { rows: users } = await client.query(
    "SELECT id,email FROM users WHERE email IN ('admin@campusloop.demo','housekeeping@campusloop.demo')"
  );
  const adminId = users.find(u => u.email === 'admin@campusloop.demo').id;
  const staffId = users.find(u => u.email === 'housekeeping@campusloop.demo').id;

  const reports = [
    ['B-07', 'Overflowing', 'Recycling bin overflowing in DSA foyer following club signups.', 'Open', 20],
    ['B-02', 'Overflowing', 'Food court organic waste bin at maximum capacity during lunch hour.', 'Open', 45],
    ['B-13', 'Misuse', 'Plastics and mixed waste tossed into compost bins near amphitheatre.', 'Scheduled', 120],
    ['B-05', 'Damaged', 'Pedal hinge jammed in Block 14 ground floor corridor.', 'Completed', 1380]
  ];

  for (const [bin, type, note, status, minutes] of reports) {
    const res = await client.query(
      `INSERT INTO reports(bin_id,reporter_id,issue_type,note,status,created_at,scheduled_at,completed_at,assigned_to,block_id,location_label,priority,is_demo,completed_kg)
       SELECT $1,$2,$3,$4,$5,NOW()-($6::text||' minutes')::interval,
         CASE WHEN $5 IN ('Scheduled','Completed') THEN NOW()-($6::text||' minutes')::interval+interval '20 minutes' END,
         CASE WHEN $5='Completed' THEN NOW()-($6::text||' minutes')::interval+interval '55 minutes' END,
         CASE WHEN $5 IN ('Scheduled','Completed') THEN $7::integer END,
         b.block_id, b.name,
         CASE WHEN $3='Overflowing' THEN 'High' ELSE 'Normal' END,
         TRUE,
         CASE WHEN $5='Completed' THEN 18.5 ELSE NULL END
       FROM bins b WHERE b.id=$1
       RETURNING id, created_at, reporter_id, status`,
      [bin, adminId, type, note, status, minutes, staffId]
    );
    if (res.rows[0]) {
      const rep = res.rows[0];
      await client.query(
        `INSERT INTO report_status_history(report_id,previous_status,new_status,changed_by,note,changed_at)
         VALUES($1,NULL,$2,$3,'Demo report logged on LPU campus',$4)`,
        [rep.id, rep.status, rep.reporter_id, rep.created_at]
      );
    }
  }

  // Populate collections history across LPU blocks
  const { rows: count } = await client.query('SELECT COUNT(*)::int AS count FROM collections');
  if (count[0].count === 0) {
    for (let day = 0; day < 28; day++) {
      const bin = bins[day % bins.length];
      const recycling = bin[2] === 'Recycling' ? 32 + (day % 12) : 0;
      const compost = bin[2] === 'Compost' ? 18 + (day % 8) : 0;
      const general = bin[2] === 'General' ? 22 + (day % 9) : 0;
      const type = bin[2];
      const quantity = recycling + compost + general;
      await client.query(
        `INSERT INTO collections(bin_id,block_id,staff_id,collected_at,waste_type,quantity_kg,recycling_kg,compost_kg,general_kg,is_demo)
         VALUES($1,(SELECT block_id FROM bins WHERE id=$1),$2,NOW()-($3::text||' days')::interval,$4,$5,$6,$7,$8,TRUE)`,
        [bin[0], staffId, day, type, quantity, recycling, compost, general]
      );
    }
  }

  await client.query('COMMIT');
  console.log('LPU Campus database ready with sample bins!');
  console.log('Demo accounts: admin@campusloop.demo / admin123 | housekeeping@campusloop.demo / clean123 | student@campusloop.demo / student123');
} catch (error) {
  await client.query('ROLLBACK');
  throw error;
} finally {
  client.release();
  await pool.end();
}
