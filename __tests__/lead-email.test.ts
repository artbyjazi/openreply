import { describe, it, expect } from "vitest";
import { buildProductEmail, extractEmail } from "../lib/email/lead-email";
import { toCsv } from "../lib/utils/csv";

describe("extractEmail", () => {
  it("finds an address inside a chatty reply and lowercases it", () => {
    expect(extractEmail("sure! it's Jane.Doe+ig@Example.co.uk, thanks")).toBe(
      "jane.doe+ig@example.co.uk"
    );
  });

  it("returns null when there is no address", () => {
    expect(extractEmail("what do you mean?")).toBeNull();
    expect(extractEmail("@janedoe")).toBeNull();
    expect(extractEmail("jane@localhost")).toBeNull();
  });

  it("drops trailing punctuation", () => {
    expect(extractEmail("jane@example.com.")).toBe("jane@example.com");
  });
});

describe("buildProductEmail", () => {
  it("escapes the message and link labels in HTML", () => {
    const { html, text } = buildProductEmail({
      body: "<b>hi</b> & welcome",
      links: [{ label: "Get \"it\"", url: "https://x.test/r/abc?a=1&b=2" }],
    });
    expect(html).toContain("&lt;b&gt;hi&lt;/b&gt; &amp; welcome");
    expect(html).toContain('href="https://x.test/r/abc?a=1&amp;b=2"');
    expect(html).not.toContain("<b>hi</b>");
    expect(text).toContain("Get \"it\": https://x.test/r/abc?a=1&b=2");
  });
});

describe("toCsv", () => {
  it("quotes fields with commas, quotes, and newlines", () => {
    expect(toCsv([["a,b", 'say "hi"', "x\ny"]])).toBe(
      '"a,b","say ""hi""","x\ny"\r\n'
    );
  });

  it("neutralizes values a spreadsheet would run as formulas", () => {
    expect(toCsv([["=HYPERLINK(\"http://evil\")", "+1", "-1", "@x", "ok"]])).toBe(
      "\"'=HYPERLINK(\"\"http://evil\"\")\",'+1,'-1,'@x,ok\r\n"
    );
  });
});
