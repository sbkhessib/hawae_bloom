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
  cost: 40,
  perUser: 1,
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
const redeem = (patient: Patient, offer: string, requestId: string = randomUUID(), patch: object = {}) =>
  call("POST", `/v1/gifts/offers/${offer}/redeem`, { requestId, cost: 40, adult: true, ...patch }, patient.headers);
const gifts = async (patient: Patient, lang = "fr") =>
  (await call("GET", `/v1/gifts?lang=${lang}`, undefined, patient.headers)).json();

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
  const proof =
    completion.type === "read"
      ? { type: "read", secondsSpent: 600 }
      : completion.type === "quiz"
        ? { type: "quiz", answers: Object.fromEntries(completion.questions!.map((q) => [q.id, q.correctIndex])) }
        : { type: "self_report", confirmed: true };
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
    expect(await gifts(patient)).toEqual({ enabled: false, balance: 0, offers: [], mine: [] });
  });

  it("closes when its settings are damaged, and keeps the codes already given readable", async () => {
    const patient = await readyPatient();
    expect((await redeem(patient, await createOffer())).statusCode).toBe(200);
    await t.db.query("UPDATE app_settings SET value = '{\"enabled\":true}' WHERE key = 'points_config'");
    const view = await gifts(patient);
    expect(view.enabled).toBe(false);
    expect(view.mine[0].code).toMatch(/^BLOOM-[A-Z2-9]{8}$/);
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
    const [{ slug }] = (await call("GET", "/v1/admin/gifts")).json().missions;
    expect((await call("PUT", "/v1/admin/gifts/missions", { points: { [slug]: 25 } })).statusCode).toBe(200);
    const find = async () =>
      (await call("GET", "/v1/admin/gifts")).json().missions.find((mission: { slug: string }) => mission.slug === slug);
    expect(await find()).toMatchObject({ points: 25, value: 25 });
    await call("PUT", "/v1/admin/gifts/missions", { points: { [slug]: null } });
    const back = await find();
    expect(back.value).toBe(CONFIG.defaults[back.type as keyof typeof CONFIG.defaults]);
    expect((await call("PUT", "/v1/admin/gifts/missions", { points: { inconnue: 5 } })).statusCode).toBe(404);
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

describe("gifts", () => {
  it("gives a code against points, in her language, and only once for the same request", async () => {
    const patient = await readyPatient();
    const offer = await createOffer();
    const shown = (await gifts(patient, "aeb")).offers.find((item: { id: string }) => item.id === offer);
    expect(shown).toMatchObject({ title: "روج هديّة", cost: 40, soldOut: false, alreadyTaken: false });
    const requestId = randomUUID();
    expect((await redeem(patient, offer, requestId)).json().balance).toBe(60);
    expect((await redeem(patient, offer, requestId)).json().balance).toBe(60);
    const view = await gifts(patient);
    expect(view.mine).toHaveLength(1);
    expect(view.mine[0]).toMatchObject({ status: "active", cost: 40, title: "Rouge à lèvres offert" });
    expect((await redeem(patient, offer)).json().error).toContain("déjà reçu");
    await call("POST", `/v1/gifts/${view.mine[0].id}/used`, undefined, patient.headers);
    expect((await gifts(patient)).mine[0].status).toBe("used");
  });

  it("never gives one code to two people, nor more codes than there are", async () => {
    const offer = await createOffer(2);
    const patients = await Promise.all(Array.from({ length: 5 }, () => readyPatient()));
    const answers = await Promise.all(patients.map((patient) => redeem(patient, offer)));
    expect(answers.map((answer) => answer.statusCode).sort()).toEqual([200, 200, 409, 409, 409]);
    const codes = (await Promise.all(patients.map((patient) => gifts(patient)))).flatMap((view) =>
      view.mine.map((gift: { code: string }) => gift.code),
    );
    expect(new Set(codes).size).toBe(2);
    const refused = patients[answers.findIndex((answer) => answer.statusCode === 409)]!;
    expect((await gifts(refused)).balance).toBe(100);
  });

  it("cannot spend the same points twice at the same moment", async () => {
    const patient = await readyPatient(50);
    const [one, two] = [await createOffer(), await createOffer()];
    const answers = await Promise.all([redeem(patient, one), redeem(patient, two)]);
    expect(answers.map((answer) => answer.statusCode).sort()).toEqual([200, 409]);
    expect((await gifts(patient)).balance).toBe(10);
  });

  it("refuses without enough points, before or after the offer, or once it is withdrawn", async () => {
    const patient = await readyPatient(39);
    expect((await redeem(patient, await createOffer())).json().error).toContain("manque des points");
    const rich = await readyPatient();
    expect((await redeem(rich, await createOffer(1, { startsOn: inDays(2) }))).statusCode).toBe(404);
    const offer = await createOffer();
    await call("POST", `/v1/admin/offers/${offer}/status`, { status: "archived" });
    expect((await redeem(rich, offer)).statusCode).toBe(404);
    const closed = await createOffer();
    await configure({ enabled: false });
    expect((await redeem(rich, closed)).statusCode).toBe(409);
  });

  it("is for adults, on an account that is neither new nor unconfirmed", async () => {
    const offer = await createOffer(5);
    const fresh = await readyPatient();
    await t.db.query("UPDATE users SET created_at = now() WHERE id = $1", [fresh.user.id]);
    expect((await gifts(fresh)).openFrom).toBe(inDays(7));
    expect((await redeem(fresh, offer)).statusCode).toBe(403);
    const unconfirmed = await readyPatient();
    await t.db.query("UPDATE users SET email_verified_at = NULL WHERE id = $1", [unconfirmed.user.id]);
    expect((await redeem(unconfirmed, offer)).statusCode).toBe(403);
    const minor = await readyPatient();
    await call("PUT", "/v1/profile", { ageRange: "13-17" }, minor.headers);
    expect((await redeem(minor, offer)).json().error).toContain("adultes");
  });

  it("gives the points back when a partner refuses a code, and never gives that code again", async () => {
    const patient = await readyPatient();
    const offer = await createOffer(1);
    await redeem(patient, offer);
    const { code } = (await gifts(patient)).mine[0];
    expect((await call("POST", `/v1/admin/offers/${offer}/refund`, { code: code.toLowerCase() })).statusCode).toBe(200);
    expect((await call("POST", `/v1/admin/offers/${offer}/refund`, { code })).statusCode).toBe(404);
    const view = await gifts(patient);
    expect(view.balance).toBe(100);
    expect(view.mine[0]).toMatchObject({ status: "refunded", code: null });
    expect(view.offers.find((item: { id: string }) => item.id === offer).soldOut).toBe(true);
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
    const patient = await readyPatient();
    const offer = await createOffer(2, { cost: 60 });
    expect((await redeem(patient, offer)).json().error).toContain("prix");
    expect((await redeem(patient, offer, randomUUID(), { cost: 60, adult: false })).statusCode).toBe(400);
    expect((await gifts(patient)).balance).toBe(100);
    expect((await redeem(patient, offer, randomUUID(), { cost: 60 })).json().balance).toBe(40);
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
    const patient = await readyPatient();
    await redeem(patient, offer);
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
    const patient = await readyPatient();
    const offer = await createOffer(1);
    await redeem(patient, offer);
    const file = (await call("GET", "/v1/me/export", undefined, patient.headers)).json();
    expect(file.points).toHaveLength(2);
    expect(file.gifts[0].title).toBe("Rouge à lèvres offert");
    expect((await call("DELETE", "/v1/me", { password: "motdepasse-test" }, patient.headers)).statusCode).toBe(200);
    for (const table of ["point_transactions", "redemptions"])
      expect(await t.db.query(`SELECT 1 FROM ${table} WHERE user_id = $1`, [patient.user.id])).toHaveLength(0);
    // The code was given: it stays taken.
    const [code] = await t.db.query<{ taken: boolean }>(
      "SELECT taken_at IS NOT NULL AS taken FROM offer_codes WHERE offer_id = $1",
      [offer],
    );
    expect(code!.taken).toBe(true);
  });
});
