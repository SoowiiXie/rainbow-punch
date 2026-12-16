ALTER TABLE notices ADD COLUMN audience TEXT NOT NULL DEFAULT 'shared'
  CHECK (audience IN ('shared', 'official', 'campaign'));
