import { describe, expect, it } from "vitest";
import { linkify, renderMarkdown } from "../../src/lib/util";
import { documentType, opensInBrowser, readUploads, shortUrl, sniffType, videoEmbed, webUrl } from "../../src/lib/workspace";

describe("links the team adds", () => {
  it("tidies web addresses", () => {
    expect(webUrl("app.example.com")).toBe("https://app.example.com/");
    expect(webUrl(" http://example.com/a?b=c ")).toBe("http://example.com/a?b=c");
    expect(webUrl("example.com:8080/x")).toBe("https://example.com:8080/x");
  });

  it("refuses anything that isn't a web address", () => {
    for (const bad of ["", "javascript:alert(1)", "JavaScript:alert(1)//x.com", "javascript:1", "data:text/html,hi", "mailto:a@b.com", "ftp://example.com", "two words.com", "localhost", undefined]) expect(webUrl(bad)).toBeNull();
  });

  it("shortens an address for reading", () => {
    expect(shortUrl("https://www.example.com/")).toBe("example.com");
    expect(shortUrl("https://example.com/admin")).toBe("example.com/admin");
  });

  it("embeds YouTube, Vimeo and Loom, and nothing else", () => {
    expect(videoEmbed("https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=3")).toBe("https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ");
    expect(videoEmbed("https://youtu.be/dQw4w9WgXcQ")).toBe("https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ");
    expect(videoEmbed("https://youtube.com/shorts/dQw4w9WgXcQ")).toBe("https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ");
    expect(videoEmbed("https://vimeo.com/123456789/abcdef1234")).toBe("https://player.vimeo.com/video/123456789?h=abcdef1234");
    expect(videoEmbed("https://www.loom.com/share/0123456789abcdef0123456789abcdef?sid=1")).toBe("https://www.loom.com/embed/0123456789abcdef0123456789abcdef");
    expect(videoEmbed("https://youtube.com.evil.example/watch?v=dQw4w9WgXcQ")).toBeNull();
    expect(videoEmbed("https://example.com/video.mp4")).toBeNull();
    expect(videoEmbed(null)).toBeNull();
  });
});

describe("uploads", () => {
  const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
  const bytes = (s: string) => new TextEncoder().encode(s);

  it("knows files by what's in them", () => {
    expect(sniffType(png)).toBe("image/png");
    expect(sniffType(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]))).toBe("image/jpeg");
    expect(sniffType(bytes("RIFF1234WEBPVP8 "))).toBe("image/webp");
    expect(sniffType(bytes("%PDF-1.7"))).toBe("application/pdf");
    expect(sniffType(bytes("<svg onload=alert(1)>"))).toBeNull();
    expect(sniffType(bytes("<!doctype html>"))).toBeNull();
    expect(sniffType(new Uint8Array())).toBeNull();
  });

  it("keeps the real type and a safe name", async () => {
    const out = await readUploads([new File([png], 'a"b/../home page.png', { type: "text/html" })]);
    expect(out).toMatchObject([{ type: "image/png", name: "ab..home page.png" }]);
  });

  it("says what's wrong", async () => {
    expect(await readUploads(new File(["<html>"], "x.png", { type: "image/png" }))).toEqual({ code: "type", text: "x.png isn't an image or a PDF." });
    expect(await readUploads(new File([new Uint8Array(8 * 1024 * 1024 + 1)], "big.png"))).toMatchObject({ code: "size", text: expect.stringMatching(/over 8 MB/) });
    expect(await readUploads(Array.from({ length: 13 }, () => new File([png], "x.png")))).toMatchObject({ code: "many" });
    expect(await readUploads(undefined)).toEqual([]);
  });
});

describe("documents people attach", () => {
  const zip = [0x50, 0x4b, 0x03, 0x04];
  const file = (sig: number[], rest = "") => new Uint8Array([...sig, ...new TextEncoder().encode(rest)]);

  it("needs both the right contents and the right ending", () => {
    expect(documentType(file(zip), "Hours.XLSX")).toMatch(/spreadsheetml\.sheet$/);
    expect(documentType(file(zip), "hours.zip")).toBeNull();
    expect(documentType(file([], "MZ program"), "hours.xlsx")).toBeNull();
    expect(documentType(file([0xd0, 0xcf, 0x11, 0xe0]), "letter.doc")).toBe("application/msword");
    expect(documentType(file([0, 0, 0, 24], "ftypheic"), "IMG_1.HEIC")).toBe("image/heic");
    expect(documentType(file([0, 0, 0, 24], "ftypqt  "), "walkthrough.mov")).toBe("video/quicktime");
    expect(documentType(file([], "a,b\n1,2"), "jobs.csv")).toBe("text/csv");
    expect(documentType(file([0]), "notes.txt")).toBeNull();
    for (const name of ["page.html", "logo.svg", "run.js", "x.constructor", "noending"]) expect(documentType(file([], "<script>"), name)).toBeNull();
  });

  it("opens pictures and PDFs in the browser, and downloads the rest", () => {
    expect(["image/png", "application/pdf"].every((type) => opensInBrowser({ type }))).toBe(true);
    expect(["image/heic", "image/svg+xml", "text/html", "text/plain", "video/mp4"].some((type) => opensInBrowser({ type }))).toBe(false);
  });

  it("are only taken where they're allowed", async () => {
    const doc = new File([file(zip)], "Plan.docx");
    expect(await readUploads(doc, { documents: true })).toMatchObject([{ name: "Plan.docx" }]);
    expect(await readUploads(doc)).toMatchObject({ code: "type" });
    expect(await readUploads(new File(["<html>"], "x.html"), { documents: true })).toMatchObject({ code: "type" });
  });
});

describe("words from people", () => {
  it("links web addresses and escapes the rest", () => {
    expect(linkify("See https://example.com/a?b=1&c=2. <b>ok</b>")).toBe('See <a href="https://example.com/a?b=1&amp;c=2" target="_blank" rel="noopener">https://example.com/a?b=1&amp;c=2</a>. &lt;b&gt;ok&lt;/b&gt;');
    expect(linkify('https://x.com/"onclick="alert(1)')).not.toContain('"onclick');
    expect(linkify("javascript:alert(1)")).toBe("javascript:alert(1)");
  });

  it("keeps each line of a note on its own line", () => {
    expect(renderMarkdown("One\nTwo\n\n- a <i>\n- b", { breaks: true })).toBe("<p>One<br>Two</p>\n<ul><li>a &lt;i&gt;</li><li>b</li></ul>");
    expect(renderMarkdown("One\nTwo")).toBe("<p>One Two</p>");
  });

  it("numbers steps and links addresses in a write-up", () => {
    expect(renderMarkdown("- a\n1. b\n2) c\n- d")).toBe("<ul><li>a</li></ul>\n<ol><li>b</li><li>c</li></ol>\n<ul><li>d</li></ul>");
    expect(renderMarkdown("See https://example.com/a. [Here](https://b.co)")).toBe('<p>See <a href="https://example.com/a" target="_blank" rel="noopener">https://example.com/a</a>. <a href="https://b.co">Here</a></p>');
    expect(renderMarkdown('https://x.com/"onclick="alert(1)')).not.toContain('"onclick');
  });
});
