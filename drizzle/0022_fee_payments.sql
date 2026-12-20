
-- P4: payment registration reuses the same member obligation.
ALTER TABLE fee_items ADD COLUMN fee_kind TEXT NOT NULL DEFAULT 'required' CHECK(fee_kind IN ('required','voluntary'));
ALTER TABLE fee_entries ADD COLUMN paid_at TEXT;
ALTER TABLE fee_entries ADD COLUMN paid_amount INTEGER CHECK(paid_amount IS NULL OR paid_amount >= 0);
ALTER TABLE fee_entries ADD COLUMN payment_method_id TEXT REFERENCES fee_methods(id);
ALTER TABLE fee_entries ADD COLUMN payment_method_name TEXT;
ALTER TABLE fee_entries ADD COLUMN payment_note TEXT;
ALTER TABLE fee_entries ADD COLUMN proof_key TEXT;
ALTER TABLE fee_entries ADD COLUMN proof_filename TEXT;
ALTER TABLE fee_entries ADD COLUMN proof_content_type TEXT;
ALTER TABLE fee_entries ADD COLUMN proof_size INTEGER;
