// EnergyPool.test.ts

import { describe, it, expect, beforeEach } from "vitest";

const ERR_NOT_AUTHORIZED = 300;
const ERR_INVALID_AMOUNT = 301;
const ERR_LISTING_NOT_FOUND = 303;
const ERR_LISTING_EXPIRED = 304;
const ERR_PRICE_MISMATCH = 307;
const ERR_SELLER_NOT_OWNER = 309;

interface Listing {
  seller: string;
  region: string;
  amountMicroKwh: bigint;
  pricePerMicroKwh: bigint;
  expiryBlock: number;
  createdAt: number;
  active: boolean;
}

class EnergyPoolMock {
  pricingContract: string = "SP000000000000000000002Q6VF78.dynamic-pricing";
  verificationContract: string =
    "SP000000000000000000002Q6VF78.supply-verification";
  listings: Map<number, Listing> = new Map();
  listingsBySeller: Map<string, number[]> = new Map();
  nextId: number = 0;
  caller: string = "ST1SELLER";
  blockHeight: number = 1000;
  oracle: string = "ST1ORACLE";
  currentPrices: Map<string, bigint> = new Map([["Downtown", 50000n]]);

  setPricingContract(contract: string): boolean {
    return true;
  }

  setVerificationContract(contract: string): boolean {
    return true;
  }

  createListing(
    region: string,
    amountMicroKwh: bigint,
    pricePerMicroKwh: bigint,
    expiryBlock: number
  ): number | false {
    if (region.length === 0 || region.length > 100) return false;
    if (amountMicroKwh < 1000000n) return false;
    if (pricePerMicroKwh <= 0n || pricePerMicroKwh > 1000000n) return false;
    if (
      expiryBlock <= this.blockHeight ||
      expiryBlock > this.blockHeight + 10080
    )
      return false;

    const currentPrice = this.currentPrices.get(region) ?? 50000n;
    const maxAllowed = currentPrice + (currentPrice * 10n) / 100n;
    if (pricePerMicroKwh > maxAllowed) return false;

    const id = this.nextId++;
    this.listings.set(id, {
      seller: this.caller,
      region,
      amountMicroKwh,
      pricePerMicroKwh,
      expiryBlock,
      createdAt: this.blockHeight,
      active: true,
    });

    const sellerList = this.listingsBySeller.get(this.caller) ?? [];
    sellerList.push(id);
    this.listingsBySeller.set(this.caller, sellerList);

    return id;
  }

  cancelListing(id: number): boolean {
    const listing = this.listings.get(id);
    if (!listing || !listing.active) return false;
    if (listing.seller !== this.caller) return false;
    if (this.blockHeight > listing.expiryBlock) return false;

    this.listings.set(id, { ...listing, active: false });
    return true;
  }

  fillListing(
    id: number,
    amountMicroKwh: bigint
  ):
    | { seller: string; buyer: string; amount: bigint; totalPrice: bigint }
    | false {
    const listing = this.listings.get(id);
    if (!listing || !listing.active) return false;
    if (this.blockHeight > listing.expiryBlock) return false;
    if (amountMicroKwh > listing.amountMicroKwh) return false;
    if (listing.seller === this.caller) return false;

    const newAmount = listing.amountMicroKwh - amountMicroKwh;
    const stillActive = newAmount > 0n;

    this.listings.set(id, {
      ...listing,
      amountMicroKwh: newAmount,
      active: stillActive,
    });

    return {
      seller: listing.seller,
      buyer: this.caller,
      amount: amountMicroKwh,
      totalPrice: amountMicroKwh * listing.pricePerMicroKwh,
    };
  }

  getListing(id: number): Listing | null {
    return this.listings.get(id) ?? null;
  }

  getListingsBySeller(seller: string): number[] {
    return this.listingsBySeller.get(seller) ?? [];
  }
}

describe("EnergyPool.clar", () => {
  let mock: EnergyPoolMock;
  let accounts: { seller: string; buyer: string; oracle: string };

  beforeEach(() => {
    mock = new EnergyPoolMock();
    accounts = {
      seller: "ST1SELLER",
      buyer: "ST2BUYER",
      oracle: "ST1ORACLE",
    };
    mock.blockHeight = 1000;
  });

  it("creates listing within 10% of current price", () => {
    mock.caller = accounts.seller;
    const id = mock.createListing("Downtown", 5000000n, 52000n, 1500);
    expect(id).not.toBe(false);
    expect(typeof id).toBe("number");
  });

  it("rejects listing price >10% above market", () => {
    mock.caller = accounts.seller;
    const id = mock.createListing("Downtown", 5000000n, 60000n, 1500);
    expect(id).toBe(false);
  });

  it("rejects listing with insufficient amount", () => {
    mock.caller = accounts.seller;
    const id = mock.createListing("Downtown", 999999n, 50000n, 1500);
    expect(id).toBe(false);
  });

  it("cancels active listing successfully", () => {
    mock.caller = accounts.seller;
    const id = mock.createListing("Downtown", 2000000n, 50000n, 1500) as number;
    const result = mock.cancelListing(id);
    expect(result).toBe(true);
    const listing = mock.getListing(id);
    expect(listing?.active).toBe(false);
  });

  it("rejects cancel by non-seller", () => {
    mock.caller = accounts.seller;
    const id = mock.createListing("Downtown", 2000000n, 50000n, 1500) as number;
    mock.caller = accounts.buyer;
    const result = mock.cancelListing(id);
    expect(result).toBe(false);
  });

  it("fills partial listing and keeps remainder active", () => {
    mock.caller = accounts.seller;
    const id = mock.createListing(
      "Downtown",
      10000000n,
      50000n,
      1500
    ) as number;
    mock.caller = accounts.buyer;
    const fill = mock.fillListing(id, 3000000n);
    expect(fill).not.toBe(false);
    const listing = mock.getListing(id);
    expect(listing?.amountMicroKwh).toBe(7000000n);
    expect(listing?.active).toBe(true);
  });

  it("fills full listing and deactivates it", () => {
    mock.caller = accounts.seller;
    const id = mock.createListing("Downtown", 2000000n, 50000n, 1500) as number;
    mock.caller = accounts.buyer;
    const fill = mock.fillListing(id, 2000000n);
    expect(fill).not.toBe(false);
    const listing = mock.getListing(id);
    expect(listing?.active).toBe(false);
  });

  it("tracks listings per seller", () => {
    mock.caller = accounts.seller;
    const id1 = mock.createListing(
      "Downtown",
      2000000n,
      50000n,
      1500
    ) as number;
    const id2 = mock.createListing("Suburb", 3000000n, 48000n, 1600) as number;
    const sellerListings = mock.getListingsBySeller(accounts.seller);
    expect(sellerListings).toContain(id1);
    expect(sellerListings).toContain(id2);
  });

  it("rejects expired listing fill", () => {
    mock.caller = accounts.seller;
    const id = mock.createListing("Downtown", 2000000n, 50000n, 1050) as number;
    mock.blockHeight = 1100;
    mock.caller = accounts.buyer;
    const result = mock.fillListing(id, 1000000n);
    expect(result).toBe(false);
  });

  it("allows listing in new region with fallback price", () => {
    mock.caller = accounts.seller;
    const id = mock.createListing("Remote", 4000000n, 52000n, 1500);
    expect(id).not.toBe(false);
  });
});
