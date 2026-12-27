import { giftsVisible, isExpired, offerState, type GiftOffer, type GiftShop } from "@/src/lib/gifts";

const offer = { cost: 40, soldOut: false, alreadyTaken: false } as GiftOffer;
const shop = { enabled: false, balance: 0, offers: [], mine: [] } as GiftShop;

it("shows nothing while the gifts are switched off, except codes already received", () => {
  expect(giftsVisible(null)).toBe(false);
  expect(giftsVisible(shop)).toBe(false);
  expect(giftsVisible({ ...shop, enabled: true })).toBe(true);
  expect(giftsVisible({ ...shop, mine: [{ id: "1" }] } as GiftShop)).toBe(true);
});

it("says why a gift cannot be chosen", () => {
  expect(offerState(offer, 40)).toBe("available");
  expect(offerState(offer, 39)).toBe("missing");
  expect(offerState({ ...offer, soldOut: true }, 100)).toBe("soldOut");
  expect(offerState({ ...offer, soldOut: true, alreadyTaken: true }, 100)).toBe("taken");
});

it("accepts a code until its last day included", () => {
  expect(isExpired({ validUntil: "2027-03-01" }, "2027-03-01")).toBe(false);
  expect(isExpired({ validUntil: "2027-03-01" }, "2027-03-02")).toBe(true);
});
