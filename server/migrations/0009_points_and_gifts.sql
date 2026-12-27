-- Points earned with missions and exchanged for partners' gifts. Switched off
-- until the administrator turns it on (app_settings, key "points_config").
-- A garden object is never spent, and its rarity has no value in points: the
-- number of points is fixed for each mission, never drawn.

-- NULL: the default of its type (read, quiz, self_report), set in the dashboard.
ALTER TABLE missions ADD COLUMN points integer CHECK (points BETWEEN 0 AND 1000);

-- A gift has a real value: the address must have been confirmed.
ALTER TABLE users ADD COLUMN email_verified_at timestamptz;
CREATE TABLE email_verifications (
  user_id     uuid PRIMARY KEY REFERENCES users (id) ON DELETE CASCADE,
  code_hash   text NOT NULL,
  attempts    integer NOT NULL DEFAULT 0,
  sent_count  integer NOT NULL DEFAULT 1,
  sent_at     timestamptz NOT NULL DEFAULT now(),
  expires_at  timestamptz NOT NULL
);

CREATE TABLE partners (
  id          uuid PRIMARY KEY,
  name        text NOT NULL CHECK (char_length(name) BETWEEN 2 AND 80),
  -- No medicine, laboratory, supplement nor clinic: such partners have no category here.
  category    text NOT NULL CHECK (category IN ('beauty', 'wellbeing', 'fashion', 'books', 'home', 'family', 'leisure')),
  website     text NOT NULL DEFAULT '',
  contact     text NOT NULL DEFAULT '',
  active      boolean NOT NULL DEFAULT true,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE offers (
  id           uuid PRIMARY KEY,
  partner_id   uuid NOT NULL REFERENCES partners (id),
  -- { "fr": { title, description, conditions }, "aeb": … }: French is required.
  texts        jsonb NOT NULL,
  cost         integer NOT NULL CHECK (cost BETWEEN 1 AND 100000),
  per_user     integer NOT NULL DEFAULT 1 CHECK (per_user BETWEEN 1 AND 20),
  starts_on    date NOT NULL,
  ends_on      date NOT NULL,
  -- Last day the partner accepts the code.
  valid_until  date NOT NULL,
  status       text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published', 'archived')),
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now(),
  CHECK (starts_on <= ends_on AND ends_on <= valid_until)
);
CREATE INDEX offers_partner ON offers (partner_id);
CREATE INDEX offers_open ON offers (ends_on) WHERE status = 'published';

-- One code, one gift. taken_at stays after an account is deleted: the code is never given twice.
CREATE TABLE offer_codes (
  id        uuid PRIMARY KEY,
  offer_id  uuid NOT NULL REFERENCES offers (id) ON DELETE CASCADE,
  code      text NOT NULL,
  taken_at  timestamptz,
  UNIQUE (offer_id, code)
);
CREATE INDEX offer_codes_free ON offer_codes (offer_id) WHERE taken_at IS NULL;

CREATE TABLE redemptions (
  id          uuid PRIMARY KEY,
  user_id     uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  offer_id    uuid NOT NULL REFERENCES offers (id),
  code_id     uuid NOT NULL UNIQUE REFERENCES offer_codes (id),
  cost        integer NOT NULL,
  status      text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'used', 'refunded')),
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX redemptions_user ON redemptions (user_id, created_at DESC);
CREATE INDEX redemptions_offer ON redemptions (offer_id);

-- The balance is the sum of the lines; a line is never changed.
CREATE TABLE point_transactions (
  id            uuid PRIMARY KEY,
  user_id       uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  -- "mission:<id>", "gift:<request id>", "refund:<redemption id>": the same event never counts twice.
  key           text NOT NULL,
  kind          text NOT NULL CHECK (kind IN ('mission', 'gift', 'refund')),
  amount        integer NOT NULL,
  mission_slug  text REFERENCES missions (slug),
  day           date NOT NULL,
  created_at    timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, key)
);
CREATE INDEX point_transactions_day ON point_transactions (user_id, day);
