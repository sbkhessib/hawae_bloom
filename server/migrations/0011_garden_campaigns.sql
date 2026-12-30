-- The advantages live in the garden: a campaign links one existing object to
-- points, to a partner's offer, or to both. Only additions: gardens, inventories,
-- points, codes and gifts already there are untouched.
-- Undo: migrations/rollback/0011_garden_campaigns.down.sql

CREATE TABLE campaigns (
  id           uuid PRIMARY KEY,
  -- For the team only.
  name         text NOT NULL CHECK (char_length(name) BETWEEN 3 AND 80),
  object_slug  text NOT NULL REFERENCES garden_objects (slug),
  offer_id     uuid REFERENCES offers (id),
  points       integer NOT NULL DEFAULT 0 CHECK (points BETWEEN 0 AND 1000),
  -- Missions to complete during the campaign: the same number for everyone, known in advance.
  -- The object of a running campaign leaves the random draw, so that chance never decides who gets a gift.
  goal         integer NOT NULL CHECK (goal BETWEEN 1 AND 60),
  badge        text NOT NULL DEFAULT 'star' CHECK (badge IN ('star', 'gift', 'halo')),
  starts_on    date NOT NULL,
  ends_on      date NOT NULL,
  status       text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published', 'paused')),
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now(),
  CHECK (starts_on <= ends_on),
  CHECK (points > 0 OR offer_id IS NOT NULL)
);
-- One campaign at a time on an object.
CREATE UNIQUE INDEX campaigns_object_published ON campaigns (object_slug) WHERE status = 'published';
CREATE INDEX campaigns_offer ON campaigns (offer_id);

-- She reached the goal: the object and the points were given, the offer (if any) is hers to claim or not.
CREATE TABLE campaign_unlocks (
  user_id      uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  campaign_id  uuid NOT NULL REFERENCES campaigns (id),
  created_at   timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, campaign_id)
);
CREATE INDEX campaign_unlocks_campaign ON campaign_unlocks (campaign_id);

-- What the offer is, for its label only.
ALTER TABLE offers ADD COLUMN kind text NOT NULL DEFAULT 'gift' CHECK (kind IN ('coupon', 'gift', 'experience', 'service'));
-- One code each (offer_codes), or one code for everybody with a quota.
ALTER TABLE offers ADD COLUMN shared_code text;
ALTER TABLE offers ADD COLUMN quota integer CHECK (quota BETWEEN 1 AND 100000);
ALTER TABLE offers ADD COLUMN show_qr boolean NOT NULL DEFAULT false;
ALTER TABLE offers ADD CONSTRAINT offers_shared_quota CHECK (shared_code IS NULL OR quota IS NOT NULL);
-- Free: earning the object is enough.
ALTER TABLE offers DROP CONSTRAINT offers_cost_check;
ALTER TABLE offers ADD CONSTRAINT offers_cost_check CHECK (cost BETWEEN 0 AND 100000);

ALTER TABLE redemptions ADD COLUMN campaign_id uuid REFERENCES campaigns (id);
-- The shared code as it was given; NULL when the code has its own line.
ALTER TABLE redemptions ADD COLUMN shared_code text;
ALTER TABLE redemptions ALTER COLUMN code_id DROP NOT NULL;
ALTER TABLE redemptions ADD CONSTRAINT redemptions_has_code CHECK (code_id IS NOT NULL OR shared_code IS NOT NULL);
-- One advantage per person and per campaign, whatever happens.
CREATE UNIQUE INDEX redemptions_once ON redemptions (user_id, campaign_id) WHERE campaign_id IS NOT NULL;

ALTER TABLE reward_transactions DROP CONSTRAINT reward_transactions_source_check;
ALTER TABLE reward_transactions ADD CONSTRAINT reward_transactions_source_check
  CHECK (source IN ('mission', 'profile', 'welcome', 'campaign'));
ALTER TABLE point_transactions DROP CONSTRAINT point_transactions_kind_check;
ALTER TABLE point_transactions ADD CONSTRAINT point_transactions_kind_check
  CHECK (kind IN ('mission', 'gift', 'refund', 'object'));

-- The theme of a personalised mission says something about her health: the points
-- ledger no longer names it, and no special number of points can be set on it.
UPDATE point_transactions SET mission_slug = NULL WHERE mission_slug IN (
  SELECT slug FROM missions WHERE (eligibility->>'requiresPersonalisation')::boolean OR eligibility ? 'topic'
);
UPDATE missions SET points = NULL WHERE (eligibility->>'requiresPersonalisation')::boolean OR eligibility ? 'topic';
