-- Using an advantage is confirmed by the partner (or by the team), never by the
-- screen of the patient: showing a code is not spending it. Only additions.

-- Key of the partner's till page: only its hash is kept.
ALTER TABLE partners ADD COLUMN till_key_hash text UNIQUE;

ALTER TABLE redemptions ADD COLUMN redeemed_at timestamptz;
ALTER TABLE redemptions ADD COLUMN redeemed_by text CHECK (redeemed_by IN ('partner', 'staff'));

-- History of each advantage; no name, and it disappears with the account.
CREATE TABLE redemption_events (
  id             uuid PRIMARY KEY,
  redemption_id  uuid NOT NULL REFERENCES redemptions (id) ON DELETE CASCADE,
  event          text NOT NULL CHECK (event IN ('claimed', 'redeemed', 'refunded')),
  actor          text NOT NULL CHECK (actor IN ('patient', 'partner', 'staff')),
  created_at     timestamptz NOT NULL DEFAULT now(),
  -- Each step happens once, even if the network makes someone press twice.
  UNIQUE (redemption_id, event)
);
