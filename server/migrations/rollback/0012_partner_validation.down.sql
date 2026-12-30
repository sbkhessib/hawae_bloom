-- Undoes 0012 by hand (never run by the server). Objects, codes, points and the
-- "used" state are kept; the history of confirmations and the till keys are lost.
BEGIN;
DROP TABLE redemption_events;
ALTER TABLE redemptions DROP COLUMN redeemed_by, DROP COLUMN redeemed_at;
ALTER TABLE partners DROP COLUMN till_key_hash;
DELETE FROM schema_migrations WHERE version = '0012_partner_validation.sql';
COMMIT;
