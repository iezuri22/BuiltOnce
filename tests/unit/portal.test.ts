import { describe, expect, it } from "vitest";
import { safePortalNext } from "../../src/lib/accounts";
import { CLIENT_PROJECT_STATUS, isRequestKind, isRequestStatus } from "../../src/lib/portal";
import { planOfferFromForm } from "../../src/views/plan-offer";
import { DEFAULT_SETTINGS } from "../../src/lib/settings";
import { cleanCode, secureToken, sha256Hex, signInCode } from "../../src/lib/tokens";
import { PROJECT_STATUSES } from "../../src/lib/types";

describe("sign-in tokens and codes", () => {
  it("makes long random tokens and hashes them", async () => {
    const t = secureToken();
    expect(t).toMatch(/^[\w-]{43}$/);
    expect(secureToken()).not.toBe(t);
    expect(await sha256Hex("abc")).toBe("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
  });

  it("makes 6-digit codes, keeping leading zeros", () => {
    const codes = Array.from({ length: 2000 }, () => signInCode());
    for (const code of codes) expect(code).toMatch(/^\d{6}$/);
    expect(new Set(codes).size).toBeGreaterThan(1900);
    // Leading zeros happen (about 10% of codes start with 0) and are kept.
    expect(codes.some((c) => c.startsWith("0"))).toBe(true);
  });

  it("reads a typed code, forgiving spaces and dashes", () => {
    expect(cleanCode("123456")).toBe("123456");
    expect(cleanCode(" 123 456 ")).toBe("123456");
    expect(cleanCode("123-456")).toBe("123456");
    expect(cleanCode("12345")).toBeNull();
    expect(cleanCode("1234567")).toBeNull();
    expect(cleanCode("12345a")).toBeNull();
    expect(cleanCode(undefined)).toBeNull();
    expect(cleanCode(["123456"])).toBeNull();
  });
});

describe("portal helpers", () => {
  it("only sends people back to portal pages after sign-in", () => {
    expect(safePortalNext("/portal/projects/abc")).toBe("/portal/projects/abc");
    expect(safePortalNext("/portal?ok=x")).toBe("/portal?ok=x");
    expect(safePortalNext("/portal")).toBe("/portal");
    expect(safePortalNext("//evil.example/portal")).toBe("/portal");
    expect(safePortalNext("https://evil.example")).toBe("/portal");
    expect(safePortalNext("/portalx")).toBe("/portal");
    expect(safePortalNext("/admin")).toBe("/portal");
    expect(safePortalNext("/portal/\\evil")).toBe("/portal");
    expect(safePortalNext(undefined)).toBe("/portal");
  });

  it("has a client-facing label for every project status", () => {
    for (const status of Object.keys(PROJECT_STATUSES)) expect(CLIENT_PROJECT_STATUS[status]).toBeTruthy();
  });

  it("validates request kinds and statuses", () => {
    expect(isRequestKind("bug")).toBe(true);
    expect(isRequestKind("toString")).toBe(false);
    expect(isRequestStatus("in_progress")).toBe(true);
    expect(isRequestStatus("constructor")).toBe(false);
  });
});

describe("care plan offers", () => {
  const tiers = DEFAULT_SETTINGS.maintenance_tiers;
  it("uses a tier's price, hours and scope", () => {
    const t = tiers[0]!;
    expect(planOfferFromForm({ tier: t.id }, tiers)).toEqual({
      tier: t.id,
      name: t.name,
      monthlyCents: t.monthly_cents,
      hoursIncluded: t.hours_included,
      scope: t.scope.join("\n"),
    });
  });

  it("needs a price for a custom plan", () => {
    expect(planOfferFromForm({ tier: "custom" }, tiers)).toMatch(/price/);
    expect(planOfferFromForm({ tier: "custom", custom_price: "$1,250", custom_hours: "6", custom_scope: "Updates\n\nBackups" }, tiers)).toEqual({
      tier: "custom",
      name: "Custom",
      monthlyCents: 125000,
      hoursIncluded: 6,
      scope: "Updates\nBackups",
    });
  });
});
