// SupplyVerification.test.ts

import { describe, it, expect, beforeEach } from "vitest";

const ERR_NOT_AUTHORIZED = 200;
const ERR_INVALID_DEVICE_ID = 201;
const ERR_DEVICE_NOT_REGISTERED = 203;
const ERR_ORACLE_NOT_SET = 204;
const ERR_DEVICE_ALREADY_EXISTS = 208;

interface Device {
  owner: string;
  location: string;
  energyType: string;
  capacityKw: bigint;
  registeredAt: number;
  verified: boolean;
}

interface Reading {
  kwhProduced: bigint;
  kwhConsumed: bigint;
  verifiedAt: number;
  blockHeight: number;
}

class SupplyVerificationMock {
  oracle: string | null = null;
  pricingContract: string = "SP000000000000000000002Q6VF78.dynamic-pricing";
  devices: Map<string, Device> = new Map();
  readings: Map<string, Reading> = new Map(); // key: `${deviceId}-${timestamp}`
  latestReading: Map<string, number> = new Map();
  caller: string = "ST1ORACLE";
  blockHeight: number = 1000;
  supplyUpdates: Array<{ region: string; amount: bigint }> = [];

  setOracle(principal: string): boolean {
    if (this.oracle !== null && this.caller !== this.oracle) return false;
    this.oracle = principal;
    return true;
  }

  registerDevice(
    deviceId: string,
    location: string,
    energyType: string,
    capacityKw: bigint
  ): boolean {
    if (!this.oracle || this.caller !== this.oracle) return false;
    if (deviceId.length === 0 || deviceId.length > 32) return false;
    if (location.length === 0 || location.length > 100) return false;
    if (!["solar", "wind", "hydro"].includes(energyType)) return false;
    if (this.devices.has(deviceId)) return false;

    this.devices.set(deviceId, {
      owner: this.caller,
      location,
      energyType,
      capacityKw,
      registeredAt: this.blockHeight,
      verified: true,
    });
    return true;
  }

  submitReading(
    deviceId: string,
    timestamp: number,
    kwhProduced: bigint,
    kwhConsumed: bigint
  ): boolean {
    if (!this.oracle || this.caller !== this.oracle) return false;
    const device = this.devices.get(deviceId);
    if (!device) return false;
    const age = this.blockHeight - timestamp;
    if (timestamp >= this.blockHeight || age > 1440) return false;
    if (kwhProduced < 0n || kwhConsumed < 0n) return false;

    const key = `${deviceId}-${timestamp}`;
    this.readings.set(key, {
      kwhProduced,
      kwhConsumed,
      verifiedAt: this.blockHeight,
      blockHeight: this.blockHeight,
    });
    this.latestReading.set(deviceId, timestamp);

    const net = kwhProduced - kwhConsumed;
    this.supplyUpdates.push({
      region: device.location,
      amount: net * 1000000n,
    });

    return true;
  }

  getDevice(deviceId: string): Device | null {
    return this.devices.get(deviceId) ?? null;
  }

  getReading(deviceId: string, timestamp: number): Reading | null {
    return this.readings.get(`${deviceId}-${timestamp}`) ?? null;
  }

  getLatestReadingTimestamp(deviceId: string): number | null {
    return this.latestReading.get(deviceId) ?? null;
  }
}

describe("SupplyVerification.clar", () => {
  let mock: SupplyVerificationMock;
  let accounts: { oracle: string; user: string; device: string };

  beforeEach(() => {
    mock = new SupplyVerificationMock();
    accounts = {
      oracle: "ST1ORACLE",
      user: "ST2USER",
      device: "SOLAR-001-ABC",
    };
    mock.blockHeight = 1000;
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

  it("registers a new solar device", () => {
    mock.caller = accounts.oracle;
    mock.setOracle(accounts.oracle);
    const result = mock.registerDevice(
      accounts.device,
      "Downtown Grid",
      "solar",
      500n
    );
    expect(result).toBe(true);
    const device = mock.getDevice(accounts.device);
    expect(device?.location).toBe("Downtown Grid");
    expect(device?.energyType).toBe("solar");
    expect(device?.capacityKw).toBe(500n);
  });

  it("rejects duplicate device registration", () => {
    mock.caller = accounts.oracle;
    mock.setOracle(accounts.oracle);
    mock.registerDevice(accounts.device, "Loc", "solar", 100n);
    const result = mock.registerDevice(accounts.device, "Loc2", "wind", 200n);
    expect(result).toBe(false);
  });

  it("submits reading and updates supply in pricing contract", () => {
    mock.caller = accounts.oracle;
    mock.setOracle(accounts.oracle);
    mock.registerDevice(accounts.device, "Suburb", "solar", 300n);
    const result = mock.submitReading(accounts.device, 995, 1500n, 200n);
    expect(result).toBe(true);
    expect(mock.supplyUpdates).toContainEqual({
      region: "Suburb",
      amount: 1300000000n, // (1500 - 200) * 1M
    });
  });

  it("rejects reading from unregistered device", () => {
    mock.caller = accounts.oracle;
    mock.setOracle(accounts.oracle);
    const result = mock.submitReading("UNKNOWN-DEVICE", 990, 100n, 10n);
    expect(result).toBe(false);
  });

  it("rejects reading older than 1440 blocks", () => {
    mock.caller = accounts.oracle;
    mock.setOracle(accounts.oracle);
    mock.registerDevice(accounts.device, "Loc", "solar", 100n);
    mock.blockHeight = 2000;
    const result = mock.submitReading(accounts.device, 500, 100n, 10n);
    expect(result).toBe(false);
  });

  it("rejects future timestamp", () => {
    mock.caller = accounts.oracle;
    mock.setOracle(accounts.oracle);
    mock.registerDevice(accounts.device, "Loc", "solar", 100n);
    const result = mock.submitReading(accounts.device, 1001, 100n, 10n);
    expect(result).toBe(false);
  });

  it("tracks latest reading timestamp", () => {
    mock.caller = accounts.oracle;
    mock.setOracle(accounts.oracle);
    mock.registerDevice(accounts.device, "Loc", "solar", 100n);
    mock.submitReading(accounts.device, 995, 100n, 10n);
    mock.submitReading(accounts.device, 996, 200n, 20n);
    const latest = mock.getLatestReadingTimestamp(accounts.device);
    expect(latest).toBe(996);
  });

  it("stores full reading data correctly", () => {
    mock.caller = accounts.oracle;
    mock.setOracle(accounts.oracle);
    mock.registerDevice(accounts.device, "Loc", "solar", 100n);
    mock.submitReading(accounts.device, 990, 750n, 50n);
    const reading = mock.getReading(accounts.device, 990);
    expect(reading?.kwhProduced).toBe(750n);
    expect(reading?.kwhConsumed).toBe(50n);
    expect(reading?.verifiedAt).toBe(1000);
  });

  it("rejects invalid energy type", () => {
    mock.caller = accounts.oracle;
    mock.setOracle(accounts.oracle);
    const result = mock.registerDevice("DEV1", "Loc", "nuclear", 100n);
    expect(result).toBe(false);
  });

  it("prevents non-oracle from registering device", () => {
    mock.caller = accounts.user;
    mock.setOracle(accounts.oracle);
    const result = mock.registerDevice("DEV1", "Loc", "solar", 100n);
    expect(result).toBe(false);
  });
});
