import { describe, it, expect, beforeEach } from "vitest";
import {
  Cl,
  ClarityValue,
  uintCV,
  stringAsciiCV,
  someCV,
  noneCV,
  tupleCV,
} from "@stacks/transactions";

const ERR_NOT_AUTHORIZED = 100;
const ERR_INVALID_SUPPLY = 101;
const ERR_INVALID_REGION = 103;
const ERR_ORACLE_NOT_SET = 110;
const ERR_PRICE_CAP_VIOLATION = 112;

interface RegionStats {
  supply: bigint;
  demand: bigint;
  basePrice: bigint;
}

class DynamicPricingMock {
  oracle: string | null = null;
  basePrice: bigint = 50000n;
  elasticity: bigint = 200n;
  minCap: bigint = 10000n;
  maxCap: bigint = 200000n;
  supply: Map<string, bigint> = new Map();
  demand: Map<string, bigint> = new Map();
  regionBase: Map<string, bigint> = new Map();
  caller: string = "ST1ORACLE";
  blockHeight: number = 100;

  setOracle(principal: string): boolean {
    if (this.oracle !== null && this.caller !== this.oracle) return false;
    this.oracle = principal;
    return true;
  }

  updateSupply(region: string, amount: bigint): boolean {
    if (!this.oracle || this.caller !== this.oracle) return false;
    if (amount < 0n || amount > 1000000000n) return false;
    if (region.length === 0 || region.length > 20) return false;
    this.supply.set(region, amount);
    this.recordPrice(region);
    return true;
  }

  updateDemand(region: string, amount: bigint): boolean {
    if (!this.oracle || this.caller !== this.oracle) return false;
    if (amount < 0n) return false;
    if (region.length === 0 || region.length > 20) return false;
    this.demand.set(region, amount);
    this.recordPrice(region);
    return true;
  }

  setRegionBasePrice(region: string, price: bigint): boolean {
    if (!this.oracle || this.caller !== this.oracle) return false;
    if (price < 100n || price > 100000n) return false;
    this.regionBase.set(region, price);
    return true;
  }

  setGlobalBasePrice(price: bigint): boolean {
    if (!this.oracle || this.caller !== this.oracle) return false;
    if (price < 100n || price > 100000n) return false;
    this.basePrice = price;
    return true;
  }

  getCurrentPrice(region: string): bigint {
    const supply = this.supply.get(region) ?? 0n;
    const demand = this.demand.get(region) ?? 0n;
    const base = this.regionBase.get(region) ?? this.basePrice;
    const surplus = supply > demand ? supply - demand : 0n;
    const drop = (surplus * this.elasticity) / (supply + 1n);
    let raw = base - drop;
    if (raw < this.minCap) raw = this.minCap;
    if (raw > this.maxCap) raw = this.maxCap;
    return raw;
  }

  private recordPrice(region: string): void {
    // Simulated
  }

  getRegionStats(region: string): RegionStats {
    return {
      supply: this.supply.get(region) ?? 0n,
      demand: this.demand.get(region) ?? 0n,
      basePrice: this.regionBase.get(region) ?? this.basePrice,
    };
  }
}

describe("DynamicPricing.clar", () => {
  let mock: DynamicPricingMock;
  let accounts: { oracle: string; user: string };

  beforeEach(() => {
    mock = new DynamicPricingMock();
    accounts = { oracle: "ST1ORACLE", user: "ST2USER" };
    mock.blockHeight = 100;
  });

  it("sets oracle successfully", () => {
    mock.caller = accounts.user;
    expect(mock.setOracle(accounts.oracle)).toBe(true);
    expect(mock.oracle).toBe(accounts.oracle);
  });

  it("rejects oracle change by non-owner", () => {
    mock.caller = accounts.user;
    mock.setOracle(accounts.oracle);
    mock.caller = accounts.user;
    expect(mock.setOracle("ST3NEW")).toBe(false);
  });

  it("updates supply and calculates lower price on surplus", () => {
    mock.caller = accounts.oracle;
    mock.setOracle(accounts.oracle);
    mock.updateSupply("downtown", 1000000n);
    mock.updateDemand("downtown", 500000n);
    const price = mock.getCurrentPrice("downtown");
    expect(price).toBeLessThan(50000n);
  });

  it("respects region-specific base price", () => {
    mock.caller = accounts.oracle;
    mock.setOracle(accounts.oracle);
    mock.setRegionBasePrice("industrial", 80000n);
    mock.updateSupply("industrial", 600000n);
    mock.updateDemand("industrial", 500000n);
    const price = mock.getCurrentPrice("industrial");
    expect(price).toBeLessThan(80000n);
  });
  
  it("rejects invalid region name", () => {
    mock.caller = accounts.oracle;
    mock.setOracle(accounts.oracle);
    expect(mock.updateSupply("a".repeat(21), 100n)).toBe(false);
  });

  it("rejects supply overflow", () => {
    mock.caller = accounts.oracle;
    mock.setOracle(accounts.oracle);
    expect(mock.updateSupply("valid", 1000000001n)).toBe(false);
  });

  it("returns correct region stats", () => {
    mock.caller = accounts.oracle;
    mock.setOracle(accounts.oracle);
    mock.updateSupply("area51", 750000n);
    mock.updateDemand("area51", 250000n);
    mock.setRegionBasePrice("area51", 60000n);
    const stats = mock.getRegionStats("area51");
    expect(stats.supply).toBe(750000n);
    expect(stats.demand).toBe(250000n);
    expect(stats.basePrice).toBe(60000n);
  });

  it("prevents non-oracle from updating supply", () => {
    mock.caller = accounts.user;
    mock.setOracle(accounts.oracle);
    expect(mock.updateSupply("hijack", 100n)).toBe(false);
  });

  it("allows batch update via simulation", () => {
    mock.caller = accounts.oracle;
    mock.setOracle(accounts.oracle);
    mock.updateSupply("batch", 800000n);
    mock.updateDemand("batch", 200000n);
    const price = mock.getCurrentPrice("batch");
    expect(price).toBeLessThan(50000n);
  });
});
