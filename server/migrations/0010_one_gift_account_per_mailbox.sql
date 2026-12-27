-- name+1@gmail.com and n.ame@gmail.com are the same mailbox: only one account per
-- mailbox can confirm its address, and therefore receive gifts.
ALTER TABLE users ADD COLUMN verified_mailbox text;
CREATE UNIQUE INDEX users_verified_mailbox ON users (verified_mailbox) WHERE verified_mailbox IS NOT NULL;
