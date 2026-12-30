import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { dayIn } from "../../shared/day";
import { mailboxOf } from "../src/email-check";
import type { MailMessage } from "../src/newsletter";
import { createStaff, createTestApp, publishAllContents, register, type TestApp } from "./helpers";

const outbox: MailMessage[] = [];
let t: TestApp;
let admin: { headers: Record<string, string> };

type Method = "GET" | "POST" | "PUT" | "DELETE";
const call = (method: Method, url: string, payload?: object, headers = admin.headers) =>
  t.app.inject({ method, url, headers, ...(payload ? { payload } : {}) });
const inDays = (days: number) => dayIn(new Date(Date.now() + days * 86_400_000));

const CONFIG = {
  enabled: true,
  defaults: { read: 10, quiz: 15, self_report: 5 },
  dailyMax: 30,
  minAccountDays: 7,
};
const configure = (patch: object = {}) => call("PUT", "/v1/admin/gifts/config", { ...CONFIG, ...patch });

type Patient = Awaited<ReturnType<typeof register>>;
/** An account old enough, with a confirmed address and some points. */
async function readyPatient(points = 100): Promise<Patient> {
  const patient = await register(t);
  await t.db.query(
    "UPDATE users SET created_at = now() - interval '30 days', email_verified_at = now() WHERE id = $1",
    [patient.user.id],
  );
  if (points)
    await t.db.query(
      "INSERT INTO point_transactions (id, user_id, key, kind, amount, day) VALUES ($1, $2, 'mission:test', 'mission', $3, current_date - 3)",
      [randomUUID(), patient.user.id, points],
    );
  return patient;
}

const offerBody = (partnerId: string, patch: object = {}) => ({
  partnerId,
  texts: {
    fr: { title: "Rouge à lèvres offert", description: "Une teinte au choix.", conditions: "Une fois par personne." },
    aeb: { title: "روج هديّة", description: "تختار اللون.", conditions: "" },
  },
  kind: "gift",
  cost: 40,
  sharedCode: null,
  quota: null,
  showQr: false,
  startsOn: inDays(-1),
  endsOn: inDays(10),
  validUntil: inDays(20),
  ...patch,
});
async function createOffer(codes = 3, patch: object = {}): Promise<string> {
  const partner = await call("POST", "/v1/admin/partners", {
    name: `Boutique ${randomUUID().slice(0, 6)}`,
    category: "beauty",
    website: "",
    contact: "",
    attest: true,
  });
  const offer = await call("POST", "/v1/admin/offers", offerBody(partner.json().id, patch));
  const { id } = offer.json();
  if (codes) {
    await call("POST", `/v1/admin/offers/${id}/codes`, { generate: codes });
    expect((await call("POST", `/v1/admin/offers/${id}/status`, { status: "published" })).statusCode).toBe(200);
  }
  return id;
}

/** A different object each time: only one campaign runs on an object. */
let objectIndex = 0;
const nextObject = async (): Promise<string> => {
  const { objects } = (await call("GET", "/v1/admin/gifts")).json();
  return objects[objectIndex++ % objects.length].slug;
};
const campaignBody = (objectSlug: string, offerId: string | null, patch: object = {}) => ({
  name: "Campagne d'essai",
  objectSlug,
  offerId,
  points: 0,
  goal: 1,
  badge: "star",
  startsOn: inDays(-1),
  endsOn: inDays(10),
  ...patch,
});
async function createCampaign(offerId: string | null, patch: object = {}) {
  const objectSlug = (patch as { objectSlug?: string }).objectSlug ?? (await nextObject());
  const created = await call("POST", "/v1/admin/campaigns", campaignBody(objectSlug, offerId, patch));
  expect(created.statusCode).toBe(200);
  const { id } = created.json();
  expect((await call("POST", `/v1/admin/campaigns/${id}/status`, { status: "published" })).statusCode).toBe(200);
  return { id: id as string, objectSlug };
}
const pause = (id: string) => call("POST", `/v1/admin/campaigns/${id}/status`, { status: "paused" });

const claim = (patient: Patient, campaign: string, patch: object = {}) =>
  call("POST", `/v1/garden/advantages/${campaign}/claim`, { cost: 40, adult: true, ...patch }, patient.headers);
const gifts = async (patient: Patient, lang = "fr") =>
  (await call("GET", `/v1/gifts?lang=${lang}`, undefined, patient.headers)).json();
const advantage = async (patient: Patient, campaign: string, lang = "fr") =>
  (await gifts(patient, lang)).advantages.find((item: { id: string }) => item.id === campaign);
const garden = async (patient: Patient) => (await call("GET", "/v1/garden", undefined, patient.headers)).json();

/** The usual way to an advantage: a patient completes her mission of the day. */
async function unlockedPatient(points = 100) {
  const patient = await readyPatient(points);
  const { first } = await completeToday(patient, 700);
  // The points of the mission itself are left out of these tests.
  await t.db.query(
    "DELETE FROM point_transactions WHERE user_id = $1 AND key LIKE 'mission:%' AND key <> 'mission:test'",
    [patient.user.id],
  );
  return { patient, first };
}

const proofFor = (completion: { type: string; questions?: { id: string; correctIndex: number }[] }) =>
  completion.type === "read"
    ? { type: "read", secondsSpent: 600 }
    : completion.type === "quiz"
      ? { type: "quiz", answers: Object.fromEntries(completion.questions!.map((q) => [q.id, q.correctIndex])) }
      : { type: "self_report", confirmed: true };

/** Today's mission, started `seconds` ago, then completed. */
async function completeToday(patient: Patient, seconds: number) {
  const { mission } = (await call("GET", "/v1/missions/today", undefined, patient.headers)).json();
  await call("POST", `/v1/missions/${mission.id}/accept`, undefined, patient.headers);
  await t.db.query("UPDATE user_missions SET history = $2::jsonb WHERE id = $1", [
    mission.id,
    JSON.stringify([{ state: "ACCEPTED", event: "accept", at: new Date(Date.now() - seconds * 1000).toISOString() }]),
  ]);
  const [row] = await t.db.query<{ completion: { type: string; questions?: { id: string; correctIndex: number }[] } }>(
    "SELECT completion FROM missions WHERE slug = $1",
    [mission.mission.slug],
  );
  const { completion } = row!;
  const proof = proofFor(completion);
  const send = () => call("POST", `/v1/missions/${mission.id}/complete`, { proof }, patient.headers);
  return { mission, type: completion.type, first: (await send()).json(), again: (await send()).json() };
}

beforeAll(async () => {
  t = await createTestApp({ mailer: { send: async (message) => void outbox.push(message) } });
  admin = await createStaff(t, "admin");
  await publishAllContents(t.db);
});
afterAll(() => t.close());
beforeEach(async () => {
  outbox.length = 0;
  await t.db.query("UPDATE missions SET points = NULL");
  await t.db.query("UPDATE campaigns SET status = 'paused'");
  await configure();
});

describe("switched off", () => {
  it("is off by default, gives no point and shows nothing", async () => {
    await t.db.query("DELETE FROM app_settings WHERE key = 'points_config'");
    expect((await call("GET", "/v1/admin/gifts")).json().config.enabled).toBe(false);
    const patient = await register(t);
    const { mission, first } = await completeToday(patient, 700);
    expect(mission.points).toBeUndefined();
    expect(first.points).toBe(0);
    expect(first.reward.outcome).toBeDefined();
    expect(first.unlocked).toEqual([]);
    expect(await gifts(patient)).toEqual({ enabled: false, balance: 0, advantages: [], older: [], history: [] });
  });

  it("closes when its settings are damaged, and keeps the codes already given readable", async () => {
    const campaign = await createCampaign(await createOffer());
    const { patient } = await unlockedPatient();
    expect((await claim(patient, campaign.id)).statusCode).toBe(200);
    await t.db.query("UPDATE app_settings SET value = '{\"enabled\":true}' WHERE key = 'points_config'");
    const view = await gifts(patient);
    expect(view.enabled).toBe(false);
    expect(view.advantages[0].code).toMatch(/^BLOOM-[A-Z2-9]{8}$/);
  });
});

describe("points of the missions", () => {
  it("gives the points of the mission once, whatever the rarity of the object", async () => {
    const patient = await register(t);
    const { mission, type, first, again } = await completeToday(patient, 700);
    const expected = CONFIG.defaults[type as keyof typeof CONFIG.defaults];
    expect(mission.points).toBe(expected);
    expect(first.points).toBe(expected);
    expect(again.points).toBe(expected);
    expect((await gifts(patient)).balance).toBe(expected);
  });

  it("follows the number chosen for one mission, or the default again", async () => {
    const { missions } = (await call("GET", "/v1/admin/gifts")).json();
    const { slug } = missions.find((mission: { locked: boolean }) => !mission.locked);
    expect((await call("PUT", "/v1/admin/gifts/missions", { points: { [slug]: 25 } })).statusCode).toBe(200);
    const find = async () =>
      (await call("GET", "/v1/admin/gifts")).json().missions.find((mission: { slug: string }) => mission.slug === slug);
    expect(await find()).toMatchObject({ points: 25, value: 25 });
    await call("PUT", "/v1/admin/gifts/missions", { points: { [slug]: null } });
    const back = await find();
    expect(back.value).toBe(CONFIG.defaults[back.type as keyof typeof CONFIG.defaults]);
    expect((await call("PUT", "/v1/admin/gifts/missions", { points: { inconnue: 5 } })).statusCode).toBe(404);
  });

  it("treats personalised missions like any other: no special number, no name in the ledger", async () => {
    const { missions } = (await call("GET", "/v1/admin/gifts")).json();
    const personal = missions.find((mission: { locked: boolean }) => mission.locked);
    expect((await call("PUT", "/v1/admin/gifts/missions", { points: { [personal.slug]: 500 } })).statusCode).toBe(422);
    await t.db.query("UPDATE missions SET points = 500 WHERE slug = $1", [personal.slug]);
    const after = (await call("GET", "/v1/admin/gifts"))
      .json()
      .missions.find((m: { slug: string }) => m.slug === personal.slug);
    expect(after.value).toBe(CONFIG.defaults[personal.type as keyof typeof CONFIG.defaults]);
    const patient = await register(t);
    const { mission } = (await call("GET", "/v1/missions/today", undefined, patient.headers)).json();
    await t.db.query(
      "UPDATE user_missions SET mission_slug = $2, state = 'ACCEPTED', history = $3::jsonb WHERE id = $1",
      [
        mission.id,
        personal.slug,
        JSON.stringify([{ state: "ACCEPTED", event: "accept", at: new Date(Date.now() - 700_000).toISOString() }]),
      ],
    );
    const [row] = await t.db.query<{
      completion: { type: string; questions?: { id: string; correctIndex: number }[] };
    }>("SELECT completion FROM missions WHERE slug = $1", [personal.slug]);
    const proof = proofFor(row!.completion);
    expect((await call("POST", `/v1/missions/${mission.id}/complete`, { proof }, patient.headers)).json().points).toBe(
      after.value,
    );
    expect(
      await t.db.query("SELECT mission_slug FROM point_transactions WHERE user_id = $1", [patient.user.id]),
    ).toEqual([{ mission_slug: null }]);
  });

  it("gives no point to an app that pretends to have read in one second", async () => {
    const patient = await register(t);
    const { first } = await completeToday(patient, 0);
    expect(first.reward.outcome).toBeDefined();
    expect(first.points).toBe(0);
  });

  it("stops at the maximum of the day", async () => {
    await t.db.query("UPDATE missions SET points = 1000");
    const patient = await register(t);
    expect((await completeToday(patient, 700)).first.points).toBe(30);
  });
});

describe("objects of the garden", () => {
  it("stays purely decorative without a campaign", async () => {
    const { patient, first } = await unlockedPatient(0);
    expect(first.reward.outcome.type).toBe("object");
    expect(first.unlocked).toEqual([]);
    expect((await gifts(patient)).advantages).toEqual([]);
    expect((await garden(patient)).inventory[first.reward.outcome.objectSlug]).toBeGreaterThan(0);
  });

  it("gives the object and its points once the goal is reached, never twice", async () => {
    const campaign = await createCampaign(null, { points: 50 });
    const patient = await readyPatient(0);
    expect(await advantage(patient, campaign.id)).toMatchObject({ state: "locked", progress: 0, goal: 1, offer: null });
    const { first, again } = await completeToday(patient, 0);
    expect(first.unlocked).toEqual([
      { campaignId: campaign.id, objectSlug: campaign.objectSlug, points: 50, hasOffer: false },
    ]);
    expect(again.unlocked).toEqual([]);
    for (let index = 0; index < 3; index += 1) await gifts(patient);
    expect((await gifts(patient)).balance).toBe(50);
    expect(await advantage(patient, campaign.id)).toMatchObject({ state: "received", progress: 1, code: null });
    expect((await garden(patient)).inventory[campaign.objectSlug]).toBe(1);
    expect((await gifts(patient)).history).toEqual([
      expect.objectContaining({ kind: "object", amount: 50, objectSlug: campaign.objectSlug }),
    ]);
  });

  it("offers an advantage she can ignore, with points, an offer, or both", async () => {
    const campaign = await createCampaign(await createOffer(3, { cost: 0 }), { points: 20 });
    await t.db.query("UPDATE garden_objects SET zones = zones || '{meadow}'::text[] WHERE slug = $1", [
      campaign.objectSlug,
    ]);
    const { patient } = await unlockedPatient(0);
    const shown = await advantage(patient, campaign.id, "aeb");
    expect(shown).toMatchObject({
      state: "available",
      points: 20,
      offer: { title: "روج هديّة", cost: 0, kind: "gift" },
    });
    // She places the object without looking at the offer.
    const { garden: before } = await garden(patient);
    let placed = false;
    for (let cell = 0; cell < 144 && !placed; cell += 1) {
      const operation = {
        type: "place",
        itemId: "essai1",
        objectSlug: campaign.objectSlug,
        x: cell % 12,
        z: Math.floor(cell / 12),
        rotation: 0,
      };
      const body = { baseVersion: before.version, operations: [operation] };
      placed = (await call("POST", "/v1/garden/operations", body, patient.headers)).statusCode === 200;
    }
    expect(placed).toBe(true);
    expect((await garden(patient)).garden.items.some((item: { id: string }) => item.id === "essai1")).toBe(true);
    expect((await advantage(patient, campaign.id)).state).toBe("available");
    expect((await claim(patient, campaign.id, { cost: 0 })).json().balance).toBe(20);
    expect((await advantage(patient, campaign.id)).state).toBe("claimed");
  });

  it("never draws the object of a running campaign: chance does not decide who gets a gift", async () => {
    const { objects } = (await call("GET", "/v1/admin/gifts")).json();
    // Every object but one is in a campaign out of reach: only that one can be drawn.
    const [kept, ...others] = objects;
    for (const object of others)
      await t.db.query(
        "INSERT INTO campaigns (id, name, object_slug, points, goal, starts_on, ends_on, status) VALUES ($1, 'Hors de portée', $2, 5, 60, current_date - 2, current_date + 5, 'published')",
        [randomUUID(), object.slug],
      );
    for (let index = 0; index < 6; index += 1) {
      const patient = await register(t);
      const { first } = await completeToday(patient, 0);
      const { outcome } = first.reward;
      if (outcome.type === "object")
        expect(others.some((object: { slug: string }) => object.slug === outcome.objectSlug)).toBe(false);
    }
    expect(kept.slug).toBeTruthy();
  });

  it("counts missions without looking at their theme", async () => {
    const campaign = await createCampaign(null, { points: 5, goal: 2 });
    const patient = await readyPatient(0);
    await completeToday(patient, 0);
    expect(await advantage(patient, campaign.id)).toMatchObject({ state: "locked", progress: 1 });
    await t.db.query(
      `INSERT INTO user_missions (id, user_id, mission_slug, kind, state, offered_on, selection_seed)
       SELECT $1, $2, slug, 'extra', 'COMPLETED', current_date, 1 FROM missions WHERE (eligibility->>'requiresPersonalisation')::boolean LIMIT 1`,
      [randomUUID(), patient.user.id],
    );
    expect((await advantage(patient, campaign.id)).progress).toBe(2);
    // Missions finished before the campaign do not count.
    await t.db.query("UPDATE user_missions SET updated_at = now() - interval '9 days' WHERE user_id = $1", [
      patient.user.id,
    ]);
    expect((await advantage(patient, campaign.id)).progress).toBe(0);
  });

  it("keeps the object when the campaign ends, is paused or loses its partner", async () => {
    const offer = await createOffer();
    const campaign = await createCampaign(offer);
    const { patient } = await unlockedPatient();
    const owns = async () => (await garden(patient)).inventory[campaign.objectSlug];
    await pause(campaign.id);
    expect(await advantage(patient, campaign.id)).toMatchObject({ state: "unavailable" });
    expect((await claim(patient, campaign.id)).statusCode).toBe(404);
    expect(await owns()).toBe(1);
    await t.db.query("UPDATE offers SET starts_on = current_date - 9, ends_on = current_date - 3 WHERE id = $1", [
      offer,
    ]);
    expect(await advantage(patient, campaign.id)).toMatchObject({ state: "expired", code: null });
    expect(await owns()).toBe(1);
    // A patient who had not unlocked it no longer hears about it.
    expect(await advantage(await readyPatient(), campaign.id)).toBeUndefined();
  });

  it("leaves existing gardens as they were", async () => {
    const patient = await readyPatient(0);
    const before = await garden(patient);
    const campaign = await createCampaign(null, { points: 5 });
    const { first } = await completeToday(patient, 0);
    const after = await garden(patient);
    expect(after.garden.items).toEqual(before.garden.items);
    for (const [slug, quantity] of Object.entries(before.inventory))
      expect(after.inventory[slug]).toBeGreaterThanOrEqual(quantity as number);
    expect(first.unlocked[0].campaignId).toBe(campaign.id);
  });

  it("does not give a second copy to someone who already owns the object, but gives the rest", async () => {
    const campaign = await createCampaign(null, { points: 30 });
    const patient = await readyPatient(0);
    await garden(patient);
    await t.db.query("INSERT INTO inventory (user_id, object_slug, quantity) VALUES ($1, $2, 1)", [
      patient.user.id,
      campaign.objectSlug,
    ]);
    await completeToday(patient, 0);
    expect((await garden(patient)).inventory[campaign.objectSlug]).toBe(1);
    expect((await gifts(patient)).balance).toBe(30);
  });
});

describe("claiming the offer of an object", () => {
  it("gives one code, even on a double tap or after a lost answer", async () => {
    const offer = await createOffer();
    const campaign = await createCampaign(offer);
    const { patient } = await unlockedPatient();
    const answers = await Promise.all([
      claim(patient, campaign.id),
      claim(patient, campaign.id),
      claim(patient, campaign.id),
    ]);
    expect(answers.map((answer) => answer.statusCode)).toEqual([200, 200, 200]);
    expect((await gifts(patient)).balance).toBe(60);
    const [{ n }] = (await t.db.query<{ n: number }>("SELECT count(*)::int AS n FROM redemptions WHERE user_id = $1", [
      patient.user.id,
    ])) as [{ n: number }];
    expect(n).toBe(1);
    const mine = await advantage(patient, campaign.id);
    expect(mine).toMatchObject({ state: "claimed", qr: null });
    expect((await call("POST", `/v1/admin/offers/${offer}/redeem`, { code: mine.code })).statusCode).toBe(200);
    expect(await advantage(patient, campaign.id)).toMatchObject({ state: "used", code: null });
    // Used: claiming again changes nothing.
    await claim(patient, campaign.id);
    expect((await gifts(patient)).balance).toBe(60);
  });

  it("gives each code to one person, and no more than there are", async () => {
    const campaign = await createCampaign(await createOffer(2));
    const patients = await Promise.all(Array.from({ length: 5 }, async () => (await unlockedPatient()).patient));
    const answers = await Promise.all(patients.map((patient) => claim(patient, campaign.id)));
    expect(answers.map((answer) => answer.statusCode).sort()).toEqual([200, 200, 409, 409, 409]);
    const seen = await Promise.all(patients.map((patient) => advantage(patient, campaign.id)));
    const codes = seen.flatMap(({ code }: { code: string | null }) => (code ? [code] : []));
    expect(new Set(codes).size).toBe(2);
    expect(seen.filter(({ state }: { state: string }) => state === "unavailable")).toHaveLength(3);
    const refused = patients[answers.findIndex((answer) => answer.statusCode === 409)]!;
    expect((await gifts(refused)).balance).toBe(100);
  });

  it("shares one code within its quota, with a QR code when the partner scans", async () => {
    const offer = await createOffer(0, { sharedCode: "bloom-ete", quota: 2, showQr: true, cost: 0, kind: "coupon" });
    expect((await call("POST", `/v1/admin/offers/${offer}/status`, { status: "published" })).statusCode).toBe(200);
    expect((await call("POST", `/v1/admin/offers/${offer}/codes`, { generate: 5 })).statusCode).toBe(409);
    const campaign = await createCampaign(offer);
    const patients = await Promise.all(Array.from({ length: 3 }, async () => (await unlockedPatient()).patient));
    const answers = await Promise.all(patients.map((patient) => claim(patient, campaign.id, { cost: 0 })));
    expect(answers.map((answer) => answer.statusCode).sort()).toEqual([200, 200, 409]);
    const mine = await advantage(patients[answers.findIndex(({ statusCode }) => statusCode === 200)]!, campaign.id);
    expect(mine.code).toBe("BLOOM-ETE");
    expect(mine.qr).toHaveLength(mine.qr[0].length);
    expect(mine.qr.join("")).toMatch(/^[01]+$/);
    const other = offerBody(
      (await call("GET", "/v1/admin/gifts")).json().offers.find((o: { id: string }) => o.id === offer).partnerId,
      {
        sharedCode: "AUTRE-CODE",
        quota: 5,
      },
    );
    expect((await call("PUT", `/v1/admin/offers/${offer}`, other)).statusCode).toBe(409);
  });

  it("cannot spend the same points twice at the same moment", async () => {
    const [one, two] = [await createCampaign(await createOffer()), await createCampaign(await createOffer())];
    const { patient } = await unlockedPatient(50);
    const answers = await Promise.all([claim(patient, one.id), claim(patient, two.id)]);
    expect(answers.map((answer) => answer.statusCode).sort()).toEqual([200, 409]);
    expect((await gifts(patient)).balance).toBe(10);
  });

  it("refuses without the object, without points, or while everything is switched off", async () => {
    const campaign = await createCampaign(await createOffer());
    expect((await claim(await readyPatient(), campaign.id)).statusCode).toBe(403);
    const { patient: poor } = await unlockedPatient(39);
    expect((await claim(poor, campaign.id)).json().error).toContain("manque des points");
    const { patient } = await unlockedPatient();
    await configure({ enabled: false });
    expect((await claim(patient, campaign.id)).statusCode).toBe(409);
    expect((await gifts(patient)).advantages[0].state).toBe("unavailable");
    expect(
      (await call("POST", `/v1/garden/advantages/${campaign.id}/claim`, { cost: 40, adult: true }, {})).statusCode,
    ).toBe(401);
  });

  it("is for adults, on an account that is neither new nor unconfirmed", async () => {
    const campaign = await createCampaign(await createOffer(5));
    const { patient: fresh } = await unlockedPatient();
    await t.db.query("UPDATE users SET created_at = now() WHERE id = $1", [fresh.user.id]);
    expect((await gifts(fresh)).openFrom).toBe(inDays(7));
    expect((await claim(fresh, campaign.id)).statusCode).toBe(403);
    const { patient: unconfirmed } = await unlockedPatient();
    await t.db.query("UPDATE users SET email_verified_at = NULL WHERE id = $1", [unconfirmed.user.id]);
    expect((await claim(unconfirmed, campaign.id)).statusCode).toBe(403);
    const { patient: minor } = await unlockedPatient();
    await call("PUT", "/v1/profile", { ageRange: "13-17" }, minor.headers);
    expect((await claim(minor, campaign.id)).json().error).toContain("adultes");
  });

  it("shows nobody else's advantages, and nobody else can use them", async () => {
    const campaign = await createCampaign(await createOffer());
    const { patient: one } = await unlockedPatient();
    await claim(one, campaign.id);
    const { redemptionId, code } = await advantage(one, campaign.id);
    const { patient: two } = await unlockedPatient();
    expect(JSON.stringify(await gifts(two))).not.toContain(code);
    // Nobody can declare a code used from the app, not even its owner.
    for (const { headers } of [one, two])
      expect((await call("POST", `/v1/gifts/${redemptionId}/used`, undefined, headers)).statusCode).toBe(404);
    expect((await advantage(one, campaign.id)).state).toBe("claimed");
  });

  it("gives the points back when a partner refuses a code, and never gives that code again", async () => {
    const offer = await createOffer(1);
    const campaign = await createCampaign(offer);
    const { patient } = await unlockedPatient();
    await claim(patient, campaign.id);
    const { code } = await advantage(patient, campaign.id);
    expect((await call("POST", `/v1/admin/offers/${offer}/refund`, { code: code.toLowerCase() })).statusCode).toBe(200);
    expect((await call("POST", `/v1/admin/offers/${offer}/refund`, { code })).statusCode).toBe(404);
    expect((await gifts(patient)).balance).toBe(100);
    expect(await advantage(patient, campaign.id)).toMatchObject({ state: "refunded", code: null });
    const { patient: next } = await unlockedPatient();
    expect((await advantage(next, campaign.id)).state).toBe("unavailable");
  });
});

describe("the partner's till", () => {
  const partnerOf = async (offer: string) =>
    (await t.db.query<{ partner_id: string }>("SELECT partner_id FROM offers WHERE id = $1", [offer]))[0]!.partner_id;
  const openTill = async (offer: string) => {
    const { key } = (await call("POST", `/v1/admin/partners/${await partnerOf(offer)}/till-key`)).json();
    return { authorization: `Till ${key}` };
  };
  const till = (headers: Record<string, string>, action: "check" | "redeem", code: string) =>
    call("POST", `/v1/partner/${action}`, { code }, headers);

  /** A patient with a claimed code, and the object of the campaign in her garden. */
  async function claimed(patch: object = {}) {
    const offer = await createOffer(3, patch);
    const campaign = await createCampaign(offer, { points: 20 });
    const { patient } = await unlockedPatient();
    const mine = await garden(patient);
    const { ZONES } = await import("../../shared/garden/engine");
    const { GARDEN_OBJECTS_BY_SLUG } = await import("../../shared/catalog");
    // Every zone is opened for the test, then the object is placed for real.
    await t.db.query("UPDATE gardens SET unlocked_zones = $2 WHERE user_id = $1", [
      patient.user.id,
      ZONES.map(({ id }) => id),
    ]);
    const zones = GARDEN_OBJECTS_BY_SLUG.get(campaign.objectSlug)!.zones;
    const taken = new Set(mine.garden.items.map((item: { x: number; z: number }) => `${item.x}:${item.z}`));
    const zone = ZONES.find(({ id }) => zones.includes(id))!;
    let cell = { x: zone.x0, z: zone.z0 };
    while (taken.has(`${cell.x}:${cell.z}`)) cell = { x: cell.x + 1, z: cell.z };
    const placed = await call(
      "POST",
      "/v1/garden/operations",
      {
        baseVersion: mine.garden.version,
        operations: [{ type: "place", itemId: "gift-item", objectSlug: campaign.objectSlug, ...cell, rotation: 90 }],
      },
      patient.headers,
    );
    expect(placed.statusCode).toBe(200);
    await claim(patient, campaign.id);
    const { code } = await advantage(patient, campaign.id);
    return { offer, campaign, patient, code, headers: await openTill(offer) };
  }

  it("confirms a code once, and leaves the object, its place and its history untouched", async () => {
    const { campaign, patient, code, headers } = await claimed();
    const before = await garden(patient);
    expect(before.garden.items.map((item: { id: string }) => item.id)).toContain("gift-item");
    // Showing or checking the code does not spend it.
    expect((await till(headers, "check", code)).json()).toMatchObject({
      state: "valid",
      title: "Rouge à lèvres offert",
    });
    expect((await advantage(patient, campaign.id)).state).toBe("claimed");
    expect((await till(headers, "redeem", code.toLowerCase())).json()).toMatchObject({
      state: "used",
      confirmed: true,
    });
    expect((await till(headers, "redeem", code)).json()).toMatchObject({ state: "used", confirmed: false });
    expect(await advantage(patient, campaign.id)).toMatchObject({ state: "used", code: null, unlocked: true });
    expect(await garden(patient)).toEqual(before);
    const events = await t.db.query(
      "SELECT e.event, e.actor FROM redemption_events e JOIN redemptions r ON r.id = e.redemption_id WHERE r.user_id = $1 ORDER BY e.created_at",
      [patient.user.id],
    );
    expect(events).toEqual([
      { event: "claimed", actor: "patient" },
      { event: "redeemed", actor: "partner" },
    ]);
    // What was used cannot be refunded behind the partner's back.
    expect((await call("POST", `/v1/admin/offers/${campaign.id}/refund`, { code })).statusCode).toBe(404);
  });

  it("accepts a code only once, even from two tills at the same moment", async () => {
    const { code, headers, patient } = await claimed();
    const answers = await Promise.all(Array.from({ length: 5 }, () => till(headers, "redeem", code)));
    expect(answers.filter((answer) => answer.json().confirmed)).toHaveLength(1);
    const [row] = await t.db.query<{ n: number }>(
      "SELECT count(*)::int AS n FROM redemption_events e JOIN redemptions r ON r.id = e.redemption_id WHERE r.user_id = $1 AND e.event = 'redeemed'",
      [patient.user.id],
    );
    expect(row!.n).toBe(1);
  });

  it("knows nothing about the patient, and nothing about the codes of others", async () => {
    const { code, headers, patient } = await claimed();
    const answer = await till(headers, "check", code);
    expect(Object.keys(answer.json()).sort()).toEqual(["conditions", "state", "title", "usedAt", "validUntil"]);
    expect(answer.body).not.toContain(patient.user.id);
    const other = await openTill(await createOffer());
    expect((await till(other, "redeem", code)).json()).toMatchObject({ state: "unknown", confirmed: false });
    for (const wrong of [{}, { authorization: "Till AAAAAA-AAAAAA-AAAAAA-AAAAAA" }, patient.headers])
      expect((await till(wrong as Record<string, string>, "redeem", code)).statusCode).toBe(401);
    // The key opens the till, and nothing else.
    expect((await call("GET", "/v1/garden", undefined, headers)).statusCode).toBe(401);
    expect((await call("GET", "/v1/admin/gifts", undefined, headers)).statusCode).toBe(401);
  });

  it("stops the previous key when a new one is made, and never keeps the key itself", async () => {
    const offer = await createOffer();
    const first = await openTill(offer);
    const second = await openTill(offer);
    expect((await call("GET", "/v1/partner", undefined, first)).statusCode).toBe(401);
    expect((await call("GET", "/v1/partner", undefined, second)).statusCode).toBe(200);
    const [row] = await t.db.query("SELECT * FROM partners WHERE id = $1", [await partnerOf(offer)]);
    expect(JSON.stringify(row)).not.toContain(second.authorization.slice(5));
    expect((await call("GET", "/v1/admin/gifts")).body).not.toContain("till_key");
  });

  it("honours a code after the campaign, but not after its last day; the object stays in both cases", async () => {
    const { offer, campaign, patient, code, headers } = await claimed();
    await pause(campaign.id);
    await call("POST", `/v1/admin/offers/${offer}/status`, { status: "archived" });
    expect((await till(headers, "check", code)).json().state).toBe("valid");
    await t.db.query(
      "UPDATE offers SET starts_on = current_date - 9, ends_on = current_date - 5, valid_until = current_date - 3 WHERE id = $1",
      [offer],
    );
    const before = await garden(patient);
    expect((await till(headers, "redeem", code)).json()).toMatchObject({ state: "expired", confirmed: false });
    expect((await advantage(patient, campaign.id)).state).toBe("expired");
    expect(await garden(patient)).toEqual(before);
    // No campaign that someone unlocked can be erased, so nothing can follow it.
    await expect(t.db.query("DELETE FROM campaigns WHERE id = $1", [campaign.id])).rejects.toThrow();
  });

  it("gives a new offer to an object she already owns, without a second object nor the old points", async () => {
    const { campaign, patient, code, headers } = await claimed();
    await till(headers, "redeem", code);
    await pause(campaign.id);
    const before = await garden(patient);
    const balance = (await gifts(patient)).balance;
    const next = await createCampaign(await createOffer(), { objectSlug: campaign.objectSlug, points: 5 });
    // The same step as after a completed mission, twice: it counts once.
    const { unlockCampaigns } = await import("../src/campaigns");
    for (const expected of [1, 0])
      expect(await t.db.transaction((tx) => unlockCampaigns(tx, t.config, patient.user.id))).toHaveLength(expected);
    expect(await advantage(patient, next.id)).toMatchObject({ state: "available", objectSlug: campaign.objectSlug });
    expect(await garden(patient)).toMatchObject({ garden: before.garden, inventory: before.inventory });
    expect((await gifts(patient)).balance).toBe(balance + 5);
  });

  it("lets the team confirm for a partner without internet, and says why it refuses", async () => {
    const { offer, patient, campaign, code } = await claimed();
    const confirmUse = (value: string) => call("POST", `/v1/admin/offers/${offer}/redeem`, { code: value });
    expect((await confirmUse("INCONNU-1")).json().error).toContain("Aucune patiente");
    expect((await confirmUse(code)).statusCode).toBe(200);
    expect((await confirmUse(code)).json().error).toContain("déjà utilisé");
    expect((await advantage(patient, campaign.id)).state).toBe("used");
    const shared = await createOffer(0, { sharedCode: "BLOOM10", quota: 5 });
    expect((await till(await openTill(shared), "redeem", "bloom10")).json()).toMatchObject({ state: "shared" });
  });

  it("serves the till page without any access to the dashboard", async () => {
    const page = await t.app.inject({ url: "/caisse/" });
    expect(page.statusCode).toBe(200);
    expect(page.body).toContain("Caisse partenaire");
    for (const file of ["caisse.js", "jsqr.js"])
      expect((await t.app.inject({ url: `/caisse/${file}` })).statusCode).toBe(200);
  });
});

describe("campaigns in the dashboard", () => {
  const save = (body: object) => call("POST", "/v1/admin/campaigns", body);

  it("links any object without a new version of the app, one campaign at a time", async () => {
    const first = await createCampaign(null, { points: 5 });
    const second = (await save(campaignBody(first.objectSlug, null, { points: 9 }))).json().id;
    const publish = () => call("POST", `/v1/admin/campaigns/${second}/status`, { status: "published" });
    expect((await publish()).json().error).toContain("déjà une campagne");
    await pause(first.id);
    expect((await publish()).statusCode).toBe(200);
  });

  it("refuses a campaign that gives nothing, an unknown object, a seed, or an offer not ready", async () => {
    const object = await nextObject();
    expect((await save(campaignBody(object, null))).statusCode).toBe(400);
    expect((await save(campaignBody("inconnu", null, { points: 5 }))).statusCode).toBe(422);
    const [seed] = await t.db.query<{ slug: string }>(
      "SELECT slug FROM garden_objects WHERE kind = 'seed' OR NOT active LIMIT 1",
    );
    expect((await save(campaignBody(seed!.slug, null, { points: 5 }))).statusCode).toBe(422);
    const { id } = (await save(campaignBody(object, await createOffer(0)))).json();
    expect((await call("POST", `/v1/admin/campaigns/${id}/status`, { status: "published" })).json().error).toContain(
      "publiée",
    );
  });

  it("protects what patients already unlocked", async () => {
    const campaign = await createCampaign(null, { points: 20, goal: 1 });
    await unlockedPatient(0);
    const edit = (patch: object) =>
      call(
        "PUT",
        `/v1/admin/campaigns/${campaign.id}`,
        campaignBody(campaign.objectSlug, null, { points: 20, ...patch }),
      );
    expect((await edit({ points: 5 })).statusCode).toBe(409);
    expect((await edit({ goal: 4 })).statusCode).toBe(409);
    expect((await edit({ endsOn: inDays(30), name: "Prolongée" })).statusCode).toBe(200);
  });

  it("only shows totals, and hides the small ones", async () => {
    const campaign = await createCampaign(await createOffer(9));
    const find = async () =>
      (await call("GET", "/v1/admin/gifts")).json().campaigns.find((item: { id: string }) => item.id === campaign.id);
    expect(await find()).toMatchObject({ unlocked: 0, viewed: 0, claimed: 0 });
    const { patient } = await unlockedPatient();
    await call("POST", `/v1/garden/advantages/${campaign.id}/view`, undefined, patient.headers);
    // Between one and four: "fewer than five".
    expect(await find()).toMatchObject({ unlocked: null, viewed: null, claimed: 0 });
    for (let index = 0; index < 4; index += 1) await unlockedPatient();
    expect((await find()).unlocked).toBe(5);
  });

  it("leaks no health information nor identity", async () => {
    const campaign = await createCampaign(await createOffer());
    const { patient } = await unlockedPatient();
    await claim(patient, campaign.id);
    const { body } = await call("GET", "/v1/admin/gifts");
    for (const secret of [patient.email, patient.user.id, "life_stages", "lifeStages", "age_range"])
      expect(body).not.toContain(secret);
    const columns = await t.db.query<{ column_name: string }>(
      "SELECT column_name FROM information_schema.columns WHERE table_name IN ('campaigns', 'campaign_unlocks', 'offers', 'offer_codes', 'partners', 'redemptions', 'point_transactions')",
    );
    expect(
      columns
        .map(({ column_name }) => column_name)
        .filter((name) => /stage|cycle|pregnan|symptom|topic|health/.test(name)),
    ).toEqual([]);
  });
});

describe("holes that must stay closed", () => {
  const confirm = async (patient: Patient) => {
    outbox.length = 0;
    await call("POST", "/v1/me/email/send-code", { language: "fr" }, patient.headers);
    const code = /\b\d{6}\b/.exec(outbox[0]!.text)![0];
    return call("POST", "/v1/me/email/verify", { code }, patient.headers);
  };

  it("knows the mailbox behind an address", () => {
    expect(mailboxOf("No.Ur+cadeau@Gmail.com")).toBe("nour@gmail.com");
    expect(mailboxOf("nour@googlemail.com")).toBe("nour@gmail.com");
    expect(mailboxOf("no.ur+2@exemple.tn")).toBe("no.ur@exemple.tn");
  });

  it("confirms one account per mailbox, and frees it when the account is deleted", async () => {
    const name = `lina${randomUUID().slice(0, 8)}`;
    const first = await register(t, `${name}@gmail.com`);
    const second = await register(t, `${name}+2@gmail.com`);
    expect((await confirm(first)).statusCode).toBe(200);
    expect((await confirm(second)).statusCode).toBe(409);
    expect((await gifts(second)).emailVerified).toBe(false);
    await call("DELETE", "/v1/me", { password: "motdepasse-test" }, first.headers);
    expect((await confirm(second)).statusCode).toBe(200);
  });

  it("never charges another price than the one she accepted, nor someone who did not declare being an adult", async () => {
    const campaign = await createCampaign(await createOffer(2, { cost: 60 }));
    const { patient } = await unlockedPatient();
    expect((await claim(patient, campaign.id)).json().error).toContain("changer");
    expect((await claim(patient, campaign.id, { cost: 60, adult: false })).statusCode).toBe(400);
    expect((await gifts(patient)).balance).toBe(100);
    expect((await claim(patient, campaign.id, { cost: 60 })).json().balance).toBe(40);
  });

  it("refuses the same code in two offers of one partner, and a change of partner once there are codes", async () => {
    const [one, two] = [await createOffer(0), await createOffer(0)];
    const { offers } = (await call("GET", "/v1/admin/gifts")).json();
    const partnerOf = (id: string) => offers.find((offer: { id: string }) => offer.id === id).partnerId;
    await call("PUT", `/v1/admin/offers/${two}`, offerBody(partnerOf(one)));
    const add = (id: string) => call("POST", `/v1/admin/offers/${id}/codes`, { codes: ["PROMO-2027"] });
    expect((await add(one)).json().added).toBe(1);
    expect((await add(two)).json()).toEqual({ added: 0, ignored: 1 });
    expect((await call("PUT", `/v1/admin/offers/${one}`, offerBody(partnerOf(two)))).statusCode).toBe(409);
  });

  it("keeps the missions working when the settings are unreadable", async () => {
    await t.db.query("UPDATE app_settings SET value = 'abîmé' WHERE key = 'points_config'");
    const patient = await register(t);
    expect((await completeToday(patient, 700)).first.reward.outcome).toBeDefined();
  });
});

describe("confirming the address", () => {
  it("sends a code, accepts it once and refuses the others", async () => {
    const patient = await register(t);
    expect((await call("POST", "/v1/me/email/send-code", { language: "aeb" }, patient.headers)).statusCode).toBe(200);
    expect(outbox[0]!.to).toBe(patient.email);
    const code = /\b\d{6}\b/.exec(outbox[0]!.text)![0];
    const wrong = code === "000000" ? "111111" : "000000";
    expect((await call("POST", "/v1/me/email/verify", { code: wrong }, patient.headers)).statusCode).toBe(422);
    expect((await call("POST", "/v1/me/email/verify", { code }, patient.headers)).statusCode).toBe(200);
    expect((await gifts(patient)).emailVerified).toBe(true);
    expect((await call("POST", "/v1/me/email/verify", { code }, patient.headers)).statusCode).toBe(422);
  });

  it("locks the code after five guesses, and limits the e-mails", async () => {
    const patient = await register(t);
    const ask = () => call("POST", "/v1/me/email/send-code", { language: "fr" }, patient.headers);
    await ask();
    const code = /\b\d{6}\b/.exec(outbox[0]!.text)![0];
    const wrong = code === "000000" ? "111111" : "000000";
    for (let index = 0; index < 5; index += 1)
      await call("POST", "/v1/me/email/verify", { code: wrong }, patient.headers);
    expect((await call("POST", "/v1/me/email/verify", { code }, patient.headers)).statusCode).toBe(422);
    for (let index = 0; index < 4; index += 1) expect((await ask()).statusCode).toBe(200);
    expect((await ask()).statusCode).toBe(429);
    expect(outbox).toHaveLength(5);
  });
});

describe("dashboard", () => {
  it("is for the administrator only", async () => {
    const patient = await register(t);
    const game = await createStaff(t, "game_admin");
    for (const { headers } of [patient, game]) {
      expect((await call("GET", "/v1/admin/gifts", undefined, headers)).statusCode).toBe(403);
      expect((await call("PUT", "/v1/admin/gifts/config", CONFIG, headers)).statusCode).toBe(403);
      expect((await call("POST", "/v1/admin/partners", {}, headers)).statusCode).toBe(403);
    }
  });

  it("refuses a partner that is not confirmed as allowed, or of an unknown kind", async () => {
    const partner = { name: "Labo", category: "beauty", website: "", contact: "" };
    expect((await call("POST", "/v1/admin/partners", { ...partner, attest: false })).statusCode).toBe(400);
    expect(
      (await call("POST", "/v1/admin/partners", { ...partner, category: "pharmacy", attest: true })).statusCode,
    ).toBe(400);
  });

  it("publishes an offer only with codes, dates to come and an active partner", async () => {
    const empty = await createOffer(0);
    const publish = (id: string) => call("POST", `/v1/admin/offers/${id}/status`, { status: "published" });
    expect((await publish(empty)).json().error).toContain("codes");
    const over = await createOffer(0, { startsOn: inDays(-9), endsOn: inDays(-2) });
    await call("POST", `/v1/admin/offers/${over}/codes`, { generate: 1 });
    expect((await publish(over)).json().error).toContain("date de fin");
    const { offers } = (await call("GET", "/v1/admin/gifts")).json();
    const { partnerId } = offers.find((offer: { id: string }) => offer.id === empty);
    await call("POST", `/v1/admin/offers/${empty}/codes`, { generate: 1 });
    await call("POST", `/v1/admin/partners/${partnerId}/active`, { active: false });
    expect((await publish(empty)).json().error).toContain("désactivé");
    const late = offerBody(partnerId, { endsOn: inDays(30) });
    expect((await call("POST", "/v1/admin/offers", late)).statusCode).toBe(400);
  });

  it("accepts the partner's own codes and ignores those already there", async () => {
    const offer = await createOffer(0);
    const add = (codes: string[]) => call("POST", `/v1/admin/offers/${offer}/codes`, { codes });
    expect((await add(["ete-2027-a", "ETE-2027-B", "ete-2027-b"])).json()).toEqual({ added: 2, ignored: 0 });
    expect((await add(["ETE-2027-B", "ETE-2027-C"])).json()).toEqual({ added: 1, ignored: 1 });
    expect((await add(["=cmd|x"])).statusCode).toBe(400);
  });

  it("gives the partner a list of codes without anyone's name, and protects a promised date", async () => {
    const offer = await createOffer(2);
    const campaign = await createCampaign(offer);
    const { patient } = await unlockedPatient();
    await claim(patient, campaign.id);
    const list = await call("GET", `/v1/admin/offers/${offer}/codes`);
    expect(
      list
        .json()
        .codes.map(({ state }: { state: string }) => state)
        .sort(),
    ).toEqual(["free", "given"]);
    expect(list.body).not.toContain(patient.email);
    expect(list.body).not.toContain(patient.user.id);
    const { partnerId } = (await call("GET", "/v1/admin/gifts"))
      .json()
      .offers.find((item: { id: string }) => item.id === offer);
    const shorter = offerBody(partnerId, { validUntil: inDays(12) });
    expect((await call("PUT", `/v1/admin/offers/${offer}`, shorter)).statusCode).toBe(409);
  });

  it("exports her points and gifts, and deletes them with the account", async () => {
    const offer = await createOffer(1);
    const campaign = await createCampaign(offer);
    const { patient } = await unlockedPatient();
    await claim(patient, campaign.id);
    const file = (await call("GET", "/v1/me/export", undefined, patient.headers)).json();
    expect(file.points).toHaveLength(2);
    expect(file.gifts[0].title).toBe("Rouge à lèvres offert");
    expect((await call("DELETE", "/v1/me", { password: "motdepasse-test" }, patient.headers)).statusCode).toBe(200);
    for (const table of ["point_transactions", "redemptions", "campaign_unlocks"])
      expect(await t.db.query(`SELECT 1 FROM ${table} WHERE user_id = $1`, [patient.user.id])).toHaveLength(0);
    // The code was given: it stays taken.
    const [code] = await t.db.query<{ taken: boolean }>(
      "SELECT taken_at IS NOT NULL AS taken FROM offer_codes WHERE offer_id = $1",
      [offer],
    );
    expect(code!.taken).toBe(true);
  });
});
