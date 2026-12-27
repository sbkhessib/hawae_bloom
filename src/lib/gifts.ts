import { LANGUAGE } from "@/src/i18n/core";

export type GiftOffer = {
  id: string;
  title: string;
  description: string;
  conditions: string;
  cost: number;
  endsOn: string;
  validUntil: string;
  partner: string;
  category: string;
  website: string;
  soldOut: boolean;
  alreadyTaken: boolean;
};

export type Gift = {
  id: string;
  title: string;
  conditions: string;
  partner: string;
  /** Null once the gift was cancelled and the points returned. */
  code: string | null;
  cost: number;
  status: "active" | "used" | "refunded";
  validUntil: string;
};

export type GiftShop = {
  enabled: boolean;
  balance: number;
  dailyMax?: number;
  emailVerified?: boolean;
  /** Date from which a recent account can receive a gift; null when it already can. */
  openFrom?: string | null;
  offers: GiftOffer[];
  mine: Gift[];
};

export const giftsPath = () => `/v1/gifts?lang=${LANGUAGE}`;

/** Nothing about gifts is shown while they are switched off, except the codes she already has. */
export const giftsVisible = (shop: GiftShop | null): shop is GiftShop =>
  Boolean(shop && (shop.enabled || shop.mine.length > 0));

export type OfferState = "available" | "soldOut" | "taken" | "missing";

export function offerState(offer: GiftOffer, balance: number): OfferState {
  if (offer.alreadyTaken) return "taken";
  if (offer.soldOut) return "soldOut";
  return balance < offer.cost ? "missing" : "available";
}

export const isExpired = (gift: Pick<Gift, "validUntil">, today: string) => gift.validUntil < today;
