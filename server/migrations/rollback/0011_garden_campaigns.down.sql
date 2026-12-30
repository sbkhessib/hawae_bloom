-- Undoes 0011 by hand (never run by the server). Objects won, points and balances
-- are kept: the lines created by campaigns are renamed, not deleted. Gifts obtained
-- with a shared code have no place in the previous model: this stops if there are any.
BEGIN;
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM redemptions WHERE code_id IS NULL) THEN
    RAISE EXCEPTION 'Des cadeaux à code partagé existent : retour arrière impossible sans les perdre.';
  END IF;
END $$;
UPDATE reward_transactions SET source = 'mission' WHERE source = 'campaign';
ALTER TABLE reward_transactions DROP CONSTRAINT reward_transactions_source_check;
ALTER TABLE reward_transactions ADD CONSTRAINT reward_transactions_source_check CHECK (source IN ('mission', 'profile', 'welcome'));
UPDATE point_transactions SET kind = 'mission' WHERE kind = 'object';
ALTER TABLE point_transactions DROP CONSTRAINT point_transactions_kind_check;
ALTER TABLE point_transactions ADD CONSTRAINT point_transactions_kind_check CHECK (kind IN ('mission', 'gift', 'refund'));
DROP INDEX redemptions_once;
ALTER TABLE redemptions DROP CONSTRAINT redemptions_has_code, DROP COLUMN shared_code, DROP COLUMN campaign_id;
ALTER TABLE redemptions ALTER COLUMN code_id SET NOT NULL;
UPDATE offers SET cost = 1 WHERE cost = 0;
ALTER TABLE offers DROP CONSTRAINT offers_cost_check, DROP CONSTRAINT offers_shared_quota;
ALTER TABLE offers ADD CONSTRAINT offers_cost_check CHECK (cost BETWEEN 1 AND 100000);
ALTER TABLE offers DROP COLUMN show_qr, DROP COLUMN quota, DROP COLUMN shared_code, DROP COLUMN kind;
DROP TABLE campaign_unlocks;
DROP TABLE campaigns;
DELETE FROM schema_migrations WHERE version = '0011_garden_campaigns.sql';
COMMIT;
