-- Bank transfer account suffix; nullable for existing records and other methods.
ALTER TABLE fee_entries ADD COLUMN bank_last5 TEXT CHECK(bank_last5 IS NULL OR (length(bank_last5)=5 AND bank_last5 NOT GLOB '*[^0-9]*'));
