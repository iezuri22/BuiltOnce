import { describe, expect, it } from "vitest";
import { safePortalNext } from "../../src/lib/accounts";
import { PBKDF2_ITERATIONS, hashPassword, passwordProblem, secureToken, sha256Hex, verifyPassword } from "../../src/lib/passwords";
import { CLIENT_PROJECT_STATUS, isRequestKind, isRequestStatus } from "../../src/lib/portal";
import { PROJECT_STATUSES } from "../../src/lib/types";

describe("client passwords", () => {
  it("hashes with a salt and verifies", async () => {
    const a = await hashPassword("correct horse battery");
    const b = await hashPassword("correct horse battery");
    expect(a).toMatch(new RegExp(`^pbkdf2-sha256\\$${PBKDF2_ITERATIONS}\\$[\\w-]{22}\\$[\\w-]{43}$`));
    expect(a).not.toBe(b);
    expect(await verifyPassword("correct horse battery", a)).toBe(true);
    expect(await verifyPassword("correct horse batterY", a)).toBe(false);
  });

  it("refuses missing, malformed and over-strong hashes", async () => {
    expect(await verifyPassword("x", null)).toBe(false);
    expect(await verifyPassword("x", "")).toBe(false);
    expect(await verifyPassword("x", "md5$1$abc$def")).toBe(false);
    const tooMany = (await hashPassword("x", 1000)).replace("$1000$", `$${PBKDF2_ITERATIONS + 1}$`);
    expect(await verifyPassword("x", tooMany)).toBe(false);
  });

  it("checks a lower iteration count it stored earlier", async () => {
    expect(await verifyPassword("pw-12345", await hashPassword("pw-12345", 1000))).toBe(true);
  });

  it("explains weak passwords", () => {
    expect(passwordProblem("short")).toMatch(/8 characters/);
    expect(passwordProblem("dana@example.com", "Dana@Example.com")).toMatch(/email/);
    expect(passwordProblem("x".repeat(201))).toMatch(/too long/);
    expect(passwordProblem("a fine password")).toBeNull();
  });

  it("makes long random tokens and hashes them", async () => {
    const t = secureToken();
    expect(t).toMatch(/^[\w-]{43}$/);
    expect(secureToken()).not.toBe(t);
    expect(await sha256Hex("abc")).toBe("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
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
