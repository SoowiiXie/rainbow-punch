-- Stage 7: race officer assignment, export audit detail, submission proof.
-- Many-to-many officers: a race can have several officers and one officer can
-- run several races; a single assigned_account_id column could not express
-- either. Only super admins assign; officers act only on assigned races.
CREATE TABLE race_officers (
  race_id TEXT NOT NULL REFERENCES race_events(id) ON DELETE CASCADE,
  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  assigned_by TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (race_id, account_id)
);
CREATE INDEX race_officers_account ON race_officers(account_id, race_id);
--> statement-breakpoint
-- Submission proof is a note/link text only; file attachments are stage 8.
ALTER TABLE race_events ADD COLUMN submitted_at TEXT;
--> statement-breakpoint
ALTER TABLE race_events ADD COLUMN submission_note TEXT
  CHECK(submission_note IS NULL OR length(submission_note) <= 1000);
--> statement-breakpoint
-- Export audit records counts (rows/fields) as JSON detail, never values.
ALTER TABLE audit_log ADD COLUMN detail TEXT;
