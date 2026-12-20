-- P2: fee items, member obligations, and configurable payment methods.
CREATE TABLE fee_items (
  id TEXT PRIMARY KEY NOT NULL,
  name TEXT NOT NULL CHECK(length(trim(name)) BETWEEN 1 AND 120),
  default_amount INTEGER NOT NULL CHECK(default_amount >= 0),
  active INTEGER NOT NULL DEFAULT 1 CHECK(active IN (0,1)),
  version INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE TABLE fee_entries (
  fee_id TEXT NOT NULL REFERENCES fee_items(id) ON DELETE RESTRICT,
  member_id TEXT NOT NULL REFERENCES dispatch_members(id) ON DELETE RESTRICT,
  amount_override INTEGER CHECK(amount_override IS NULL OR amount_override >= 0),
  version INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (fee_id, member_id)
);
CREATE TABLE fee_methods (
  id TEXT PRIMARY KEY NOT NULL,
  name TEXT NOT NULL UNIQUE CHECK(length(trim(name)) BETWEEN 1 AND 80),
  instructions TEXT NOT NULL DEFAULT '' CHECK(length(instructions) <= 1200),
  active INTEGER NOT NULL DEFAULT 1 CHECK(active IN (0,1)),
  version INTEGER NOT NULL DEFAULT 1
);
INSERT INTO fee_methods (id,name) VALUES ('bank_transfer','銀行轉帳'),('line_pay','LINE Pay'),('other','其他');
