CREATE TABLE IF NOT EXISTS campus_blocks (
  id SERIAL PRIMARY KEY,
  name TEXT NOT NULL UNIQUE
);

CREATE TABLE IF NOT EXISTS users (
  id SERIAL PRIMARY KEY,
  name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('student', 'housekeeping', 'admin')),
  block_id INTEGER REFERENCES campus_blocks(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS bins (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  waste_type TEXT NOT NULL CHECK (waste_type IN ('Recycling', 'General', 'Compost')),
  fill_level INTEGER NOT NULL DEFAULT 0 CHECK (fill_level BETWEEN 0 AND 100),
  latitude DOUBLE PRECISION NOT NULL,
  longitude DOUBLE PRECISION NOT NULL,
  block_id INTEGER REFERENCES campus_blocks(id),
  last_collected_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
ALTER TABLE bins ADD COLUMN IF NOT EXISTS is_demo BOOLEAN NOT NULL DEFAULT FALSE;

CREATE TABLE IF NOT EXISTS reports (
  id BIGSERIAL PRIMARY KEY,
  bin_id TEXT NOT NULL REFERENCES bins(id),
  reporter_id INTEGER REFERENCES users(id),
  issue_type TEXT NOT NULL CHECK (issue_type IN ('Overflowing', 'Misuse', 'Damaged')),
  note TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'Open' CHECK (status IN ('Open', 'Scheduled', 'Completed')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  scheduled_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ,
  assigned_to INTEGER REFERENCES users(id)
);

CREATE TABLE IF NOT EXISTS collections (
  id BIGSERIAL PRIMARY KEY,
  bin_id TEXT NOT NULL REFERENCES bins(id),
  staff_id INTEGER REFERENCES users(id),
  collected_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  recycling_kg NUMERIC(8,2) NOT NULL DEFAULT 0,
  compost_kg NUMERIC(8,2) NOT NULL DEFAULT 0,
  general_kg NUMERIC(8,2) NOT NULL DEFAULT 0
);

ALTER TABLE reports ALTER COLUMN bin_id DROP NOT NULL;
ALTER TABLE reports ADD COLUMN IF NOT EXISTS block_id INTEGER REFERENCES campus_blocks(id);
ALTER TABLE reports ADD COLUMN IF NOT EXISTS location_label TEXT NOT NULL DEFAULT '';
ALTER TABLE reports ADD COLUMN IF NOT EXISTS reported_latitude DOUBLE PRECISION;
ALTER TABLE reports ADD COLUMN IF NOT EXISTS reported_longitude DOUBLE PRECISION;
ALTER TABLE reports ADD COLUMN IF NOT EXISTS photo_url TEXT;
ALTER TABLE reports ADD COLUMN IF NOT EXISTS priority TEXT NOT NULL DEFAULT 'Normal';
ALTER TABLE reports ADD COLUMN IF NOT EXISTS completed_kg NUMERIC(8,2);
ALTER TABLE reports ADD COLUMN IF NOT EXISTS completion_note TEXT NOT NULL DEFAULT '';
ALTER TABLE reports ADD COLUMN IF NOT EXISTS status_updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();
ALTER TABLE reports ADD COLUMN IF NOT EXISTS is_demo BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE reports DROP CONSTRAINT IF EXISTS reports_issue_type_check;
ALTER TABLE reports ADD CONSTRAINT reports_issue_type_check
  CHECK (issue_type IN ('Overflowing', 'Misuse', 'Damaged', 'Missing Bin'));
UPDATE reports r SET block_id=b.block_id,location_label=b.name
  FROM bins b WHERE r.bin_id=b.id AND (r.block_id IS NULL OR r.location_label='');

ALTER TABLE collections ADD COLUMN IF NOT EXISTS quantity_kg NUMERIC(8,2) NOT NULL DEFAULT 0;
ALTER TABLE collections ADD COLUMN IF NOT EXISTS completion_note TEXT NOT NULL DEFAULT '';
ALTER TABLE collections ADD COLUMN IF NOT EXISTS is_demo BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE collections ALTER COLUMN bin_id DROP NOT NULL;
ALTER TABLE collections ADD COLUMN IF NOT EXISTS block_id INTEGER REFERENCES campus_blocks(id);
ALTER TABLE collections ADD COLUMN IF NOT EXISTS waste_type TEXT NOT NULL DEFAULT 'General';
UPDATE collections c SET block_id=b.block_id,waste_type=b.waste_type,
  quantity_kg=CASE WHEN c.quantity_kg=0 THEN c.recycling_kg+c.compost_kg+c.general_kg ELSE c.quantity_kg END
  FROM bins b WHERE c.bin_id=b.id AND (c.block_id IS NULL OR c.quantity_kg=0);

CREATE TABLE IF NOT EXISTS report_status_history (
  id BIGSERIAL PRIMARY KEY,
  report_id BIGINT NOT NULL REFERENCES reports(id) ON DELETE CASCADE,
  previous_status TEXT,
  new_status TEXT NOT NULL CHECK (new_status IN ('Open', 'Scheduled', 'Completed')),
  changed_by INTEGER REFERENCES users(id),
  note TEXT NOT NULL DEFAULT '',
  changed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS reports_status_created_idx ON reports(status, created_at DESC);
CREATE INDEX IF NOT EXISTS collections_collected_at_idx ON collections(collected_at DESC);
CREATE INDEX IF NOT EXISTS report_history_report_idx ON report_status_history(report_id, changed_at DESC);
