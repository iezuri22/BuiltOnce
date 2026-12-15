import { describe, expect, it } from "vitest";
import { addDays, clampText, escapeHtml, formatMoney, isEmail, lines, parseMoneyToCents, renderMarkdown, slugify } from "../../src/lib/util";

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
