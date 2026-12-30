CREATE TABLE IF NOT EXISTS upload_batch (
  id BIGINT PRIMARY KEY AUTO_INCREMENT,
  filename VARCHAR(512) NOT NULL,
  uploaded_at CHAR(24) NOT NULL,
  total_count INT UNSIGNED NOT NULL,
  valid_count INT UNSIGNED NOT NULL,
  invalid_count INT UNSIGNED NOT NULL,
  CHECK (total_count = valid_count + invalid_count),
  INDEX idx_upload_time (uploaded_at DESC, id DESC)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS validation_record (
  id BIGINT PRIMARY KEY AUTO_INCREMENT,
  batch_id BIGINT NOT NULL,
  record_no INT UNSIGNED NOT NULL CHECK (record_no > 0),
  name MEDIUMTEXT NOT NULL,
  email MEDIUMTEXT NOT NULL,
  department MEDIUMTEXT NOT NULL,
  is_valid TINYINT NOT NULL CHECK (is_valid IN (0,1)),
  errors_json TEXT NOT NULL,
  FOREIGN KEY (batch_id) REFERENCES upload_batch(id),
  UNIQUE (batch_id, record_no),
  INDEX idx_export (batch_id, is_valid, record_no)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
