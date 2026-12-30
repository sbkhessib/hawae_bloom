import {
  advantageOf,
  gardenBadges,
  matchesFilter,
  qrRuns,
  type Advantage,
  type Advantages,
  type AdvantageState,
} from "@/src/lib/gifts";

const advantage = (state: AdvantageState, patch: Partial<Advantage> = {}): Advantage => ({
  id: state,
  objectSlug: "olive-tree",
  badge: "star",
  points: 0,
  goal: 3,
  progress: 3,
  unlocked: state !== "locked",
  state,
  endsOn: "2027-03-01",
  offer: null,
  redemptionId: null,
  code: null,
  qr: null,
  ...patch,
});
const data = (...advantages: Advantage[]): Advantages => ({
  enabled: true,
  balance: 0,
  advantages,
  older: [],
  history: [],
});

it("leaves an object without a campaign purely decorative", () => {
  expect(advantageOf(null, "olive-tree")).toBeNull();
  expect(advantageOf(data(), "olive-tree")).toBeNull();
  expect(advantageOf(data(advantage("available", { objectSlug: "fennec" })), "olive-tree")).toBeNull();
});

it("shows what she can use before what is over, when an object had several campaigns", () => {
  expect(advantageOf(data(advantage("expired"), advantage("available")), "olive-tree")?.state).toBe("available");
  expect(advantageOf(data(advantage("used"), advantage("claimed")), "olive-tree")?.state).toBe("claimed");
});

it("marks only the objects that have something waiting, so that the garden is not a billboard", () => {
  const states: AdvantageState[] = [
    "locked",
    "received",
    "available",
    "claimed",
    "used",
    "refunded",
    "expired",
    "unavailable",
  ];
  const badges = gardenBadges(data(...states.map((state) => advantage(state, { objectSlug: state }))));
  expect([...badges.keys()]).toEqual(["available", "claimed"]);
});

it("sorts the inventory without ever hiding an object from the full list", () => {
  const offer = { partner: "Boutique" } as Advantage["offer"];
  expect(matchesFilter(null, "all")).toBe(true);
  expect(matchesFilter(advantage("expired"), "all")).toBe(true);
  expect(matchesFilter(null, "partner")).toBe(false);
  expect(matchesFilter(advantage("received", { points: 5 }), "points")).toBe(true);
  expect(matchesFilter(advantage("available", { offer }), "partner")).toBe(true);
  expect(matchesFilter(advantage("locked"), "available")).toBe(true);
  expect(matchesFilter(advantage("used"), "used")).toBe(true);
  expect(matchesFilter(advantage("unavailable"), "expired")).toBe(true);
});

it("draws the dark parts of a QR code in runs", () => {
  expect(qrRuns("1101110")).toEqual([
    { start: 0, length: 2 },
    { start: 3, length: 3 },
  ]);
  expect(qrRuns("000")).toEqual([]);
});
