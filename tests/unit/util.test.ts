import { afterEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_TIME_ZONE, addDays, clampText, dayOf, escapeHtml, formatDate, formatMoney, isEmail, lines, parseMoneyToCents, renderMarkdown, sayDates, setTimeZone, slugify, todayIso } from "../../src/lib/util";

describe("the business's time zone", () => {
  afterEach(() => {
    setTimeZone(DEFAULT_TIME_ZONE);
    vi.useRealTimers();
  });

  it("dates an evening's work that evening, not tomorrow", () => {
    expect(dayOf("2026-12-23T02:30:00Z")).toBe("2026-12-22");
    expect(formatDate("2026-12-23T02:30:00Z")).toBe("Dec 22, 2026");
    vi.useFakeTimers({ now: new Date("2027-01-01T06:59:00Z") });
    expect(todayIso()).toBe("2026-12-31");
    vi.setSystemTime(new Date("2027-01-01T07:00:00Z"));
    expect(todayIso()).toBe("2027-01-01");
  });

  it("follows the zone in Settings, and ignores one that doesn't exist", () => {
    setTimeZone("Asia/Tokyo");
    expect(dayOf("2026-12-22T16:00:00Z")).toBe("2026-12-23");
    setTimeZone("Mars/Olympus");
    expect(dayOf("2026-12-22T16:00:00Z")).toBe("2026-12-23");
    setTimeZone("America/New_York");
    expect([dayOf("2026-07-02T03:59:00Z"), dayOf("2026-12-02T04:59:00Z")]).toEqual(["2026-07-01", "2026-12-01"]);
  });

  it("leaves a plain date alone in every zone", () => {
    for (const zone of ["Pacific/Honolulu", "UTC", "Pacific/Auckland"]) {
      setTimeZone(zone);
      expect([dayOf("2026-12-22"), formatDate("2026-12-22")]).toEqual(["2026-12-22", "Dec 22, 2026"]);
    }
  });

  it("puts dates inside a sentence into words", () => {
    const year = new Date().getUTCFullYear();
    expect(sayDates(`Launch moves from ${year}-01-08 to ${year}-01-20.`)).toBe("Launch moves from Jan 8 to Jan 20.");
    expect(sayDates("Order 2026-99-99 and part 12026-01-20")).toBe("Order 2026-99-99 and part 12026-01-20");
  });
});

describe("money", () => {
  it("formats whole dollars without cents and keeps cents when present", () => {
    expect(formatMoney(150000)).toBe("$1,500");
    expect(formatMoney(150050)).toBe("$1,500.50");
    expect(formatMoney(null)).toBe("$0");
  });

  it("parses typed amounts into cents", () => {
    expect(parseMoneyToCents("$1,250.50")).toBe(125050);
    expect(parseMoneyToCents("1250")).toBe(125000);
    expect(parseMoneyToCents(" 0.1 ")).toBe(10);
    expect(parseMoneyToCents("")).toBeNull();
    expect(parseMoneyToCents("abc")).toBeNull();
    expect(parseMoneyToCents("-5")).toBeNull();
  });
});

describe("text helpers", () => {
  it("adds days across month ends", () => {
    expect(addDays("2026-01-30", 3)).toBe("2026-02-02");
    expect(addDays("2026-12-31T10:00:00Z", 1)).toBe("2027-01-01");
  });

  it("slugifies titles", () => {
    expect(slugify("How we cut intake time — in half!")).toBe("how-we-cut-intake-time-in-half");
  });

  it("clamps long text with an ellipsis", () => {
    expect(clampText("short", 10)).toBe("short");
    expect(clampText("a".repeat(20), 10).length).toBeLessThanOrEqual(10);
  });

  it("splits lines and strips bullets", () => {
    expect(lines("- one\n\n• two\n* three\n  four  ")).toEqual(["one", "two", "three", "four"]);
  });

  it("validates emails loosely", () => {
    expect(isEmail("a@b.co")).toBe(true);
    expect(isEmail("not an email")).toBe(false);
  });
});

describe("renderMarkdown", () => {
  it("renders headings, lists, emphasis and links", () => {
    const html = renderMarkdown("# Title\n\nSome **bold** and *soft* text.\n\n- one\n- [two](https://example.com)");
    expect(html).toContain("<h2>Title</h2>");
    expect(html).toContain("<strong>bold</strong>");
    expect(html).toContain("<em>soft</em>");
    expect(html).toContain('<li><a href="https://example.com">two</a></li>');
  });

  it("escapes HTML and refuses javascript links", () => {
    const html = renderMarkdown('<script>alert(1)</script> [x](javascript:alert(1))');
    expect(html).not.toContain("<script>");
    expect(html).not.toContain('href="javascript:');
    expect(escapeHtml(`"<'&>`)).toBe("&quot;&lt;&#39;&amp;&gt;");
  });
});
