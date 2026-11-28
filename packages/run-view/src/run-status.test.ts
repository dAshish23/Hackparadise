/**
 * Unit tests for USD-to-INR cost formatting so zero, sub-cent, sub-dollar, and dollar amounts
 * stay consistent across headers and run estimates.
 */
import { describe, expect, it } from "vitest";
import { formatUsd } from "./run-status";

describe("formatUsd", () => {
  it("formats zero cost in USD and INR", () => {
    expect(formatUsd(0)).toBe("$0 (₹0)");
  });

  it("formats sub-cent amounts with four USD decimals and two INR decimals", () => {
    expect(formatUsd(0.005)).toBe("$0.0050 (~₹0.42)");
  });

  it("formats sub-dollar amounts with three USD decimals and whole INR", () => {
    expect(formatUsd(0.02)).toBe("$0.020 (~₹2)");
  });

  it("formats dollar amounts with two USD decimals and whole INR", () => {
    expect(formatUsd(1.5)).toBe("$1.50 (~₹125)");
  });
});
