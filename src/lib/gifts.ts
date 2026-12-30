import { LANGUAGE } from "@/src/i18n/core";

/**
 * Advantages of the garden's objects, as the server describes them. The object
 * itself never depends on them: it stays hers when an advantage is used,
 * refused, expired or withdrawn.
 */
export type AdvantageState =
  "locked" | "received" | "available" | "claimed" | "used" | "refunded" | "expired" | "unavailable";

export type AdvantageOffer = {
  kind: "coupon" | "gift" | "experience" | "service";
  title: string;
  description: string;
  conditions: string;
  partner: string;
  /** In points; 0 when earning the object is enough. */
  cost: number;
  endsOn: string;
  validUntil: string;
};

export type Advantage = {
  id: string;
  objectSlug: string;
  badge: "star" | "gift" | "halo";
  points: number;
  /** Missions to complete, and how many are done: the same number for everyone. */
  goal: number;
  progress: number;
  unlocked: boolean;
  state: AdvantageState;
  endsOn: string;
  offer: AdvantageOffer | null;
  redemptionId: string | null;
  code: string | null;
  /** Rows of 0 and 1. */
  qr: string[] | null;
};

export type PointLine = {
  kind: "mission" | "object" | "gift" | "refund";
  amount: number;
  objectSlug: string | null;
  at: string;
};

export type OlderGift = {
  id: string;
  title: string;
  partner: string;
  status: "active" | "used" | "refunded";
  code: string | null;
  validUntil: string;
};

export type Advantages = {
  enabled: boolean;
  balance: number;
  dailyMax?: number;
  emailVerified?: boolean;
  /** Date from which a recent account can claim an offer; null when it already can. */
  openFrom?: string | null;
  advantages: Advantage[];
  older: OlderGift[];
  history: PointLine[];
};

export const giftsPath = () => `/v1/gifts?lang=${LANGUAGE}`;

/** The advantage shown on an object: the one she can use first, then the most recent. */
const ORDER: AdvantageState[] = [
  "claimed",
  "available",
  "received",
  "locked",
  "unavailable",
  "used",
  "refunded",
  "expired",
];
export function advantageOf(data: Advantages | null, objectSlug: string): Advantage | null {
  const mine = (data?.advantages ?? []).filter((item) => item.objectSlug === objectSlug);
  return mine.sort((a, b) => ORDER.indexOf(a.state) - ORDER.indexOf(b.state))[0] ?? null;
}

/** Discreet marks in the garden: only where something is waiting for her, never on every object. */
export function gardenBadges(data: Advantages | null): ReadonlyMap<string, Advantage["badge"]> {
  return new Map(
    (data?.advantages ?? [])
      .filter(({ state }) => state === "available" || state === "claimed")
      .map(({ objectSlug, badge }) => [objectSlug, badge]),
  );
}

export const INVENTORY_FILTERS = ["all", "points", "partner", "available", "used", "expired"] as const;
export type InventoryFilter = (typeof INVENTORY_FILTERS)[number];

export function matchesFilter(advantage: Advantage | null, filter: InventoryFilter): boolean {
  if (filter === "all") return true;
  if (!advantage) return false;
  if (filter === "points") return advantage.points > 0;
  if (filter === "partner") return advantage.offer !== null;
  if (filter === "available") return ["available", "claimed", "locked"].includes(advantage.state);
  if (filter === "used") return advantage.state === "used" || advantage.state === "received";
  return ["expired", "unavailable", "refunded"].includes(advantage.state);
}

/** Runs of dark modules, so that a QR code takes tens of views instead of hundreds. */
export function qrRuns(row: string): { start: number; length: number }[] {
  return [...row.matchAll(/1+/g)].map((match) => ({ start: match.index, length: match[0].length }));
}
