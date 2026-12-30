CREATE TABLE IF NOT EXISTS upload_batch (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  filename TEXT NOT NULL,
  uploaded_at TEXT NOT NULL,
  total_count INTEGER NOT NULL CHECK(total_count >= 0),
  valid_count INTEGER NOT NULL CHECK(valid_count >= 0),
  invalid_count INTEGER NOT NULL CHECK(invalid_count >= 0),
  CHECK(total_count = valid_count + invalid_count)
);
CREATE INDEX IF NOT EXISTS idx_upload_time ON upload_batch(uploaded_at DESC, id DESC);
CREATE TABLE IF NOT EXISTS validation_record (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  batch_id INTEGER NOT NULL REFERENCES upload_batch(id),
  record_no INTEGER NOT NULL CHECK(record_no > 0),
  name TEXT NOT NULL,
  email TEXT NOT NULL,
  department TEXT NOT NULL,
  is_valid INTEGER NOT NULL CHECK(is_valid IN (0,1)),
  errors_json TEXT NOT NULL,
  UNIQUE(batch_id, record_no)
);
