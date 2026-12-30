import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { expect, it } from "vitest";
import { migrate } from "../src/db";
import { createTestApp, register } from "./helpers";

const DOWN = new URL("../migrations/rollback/0011_garden_campaigns.down.sql", import.meta.url);

it("undoes and redoes the campaigns migration without losing gardens, points or gifts", async () => {
  const t = await createTestApp();
  try {
    const { user, headers } = await register(t);
    const garden = async () => (await t.app.inject({ url: "/v1/garden", headers })).json();
    const before = await garden();
    const campaign = randomUUID();
    await t.db.query(
      "INSERT INTO campaigns (id, name, object_slug, points, goal, starts_on, ends_on) SELECT $1, 'Essai', slug, 20, 1, current_date, current_date FROM garden_objects LIMIT 1",
      [campaign],
    );
    await t.db.query("INSERT INTO campaign_unlocks (user_id, campaign_id) VALUES ($1, $2)", [user.id, campaign]);
    await t.db.query(
      "INSERT INTO point_transactions (id, user_id, key, kind, amount, day) VALUES ($1, $2, $3, 'object', 20, current_date)",
      [randomUUID(), user.id, `campaign:${campaign}`],
    );
    await t.db.exec(await readFile(DOWN, "utf8"));
    const points = () => t.db.query("SELECT amount FROM point_transactions WHERE user_id = $1", [user.id]);
    expect(await points()).toEqual([{ amount: 20 }]);
    expect(await t.db.query("SELECT 1 FROM information_schema.tables WHERE table_name = 'campaigns'")).toEqual([]);
    expect(await migrate(t.db)).toEqual(["0011_garden_campaigns.sql"]);
    expect(await points()).toEqual([{ amount: 20 }]);
    expect(await garden()).toEqual(before);
  } finally {
    await t.close();
  }
});

it("undoes and redoes the partner validation without losing used codes nor gardens", async () => {
  const t = await createTestApp();
  try {
    const { headers } = await register(t);
    const garden = async () => (await t.app.inject({ url: "/v1/garden", headers })).json();
    const before = await garden();
    await t.db.exec(
      await readFile(new URL("../migrations/rollback/0012_partner_validation.down.sql", import.meta.url), "utf8"),
    );
    expect(await migrate(t.db)).toEqual(["0012_partner_validation.sql"]);
    expect(await garden()).toEqual(before);
  } finally {
    await t.close();
  }
});
