import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { mdToHtml, page } from "../src/legalPages.js";

const root = new URL("../../../", import.meta.url);

describe("legal pages (title screen links)", () => {
  it("the served pages match docs/legal (run packages/tools/src/legalPages.ts after editing the drafts)", () => {
    for (const name of ["privacy", "terms"]) {
      const md = readFileSync(new URL(`docs/legal/${name}.md`, root), "utf8");
      expect(readFileSync(new URL(`packages/client/public/legal/${name}.html`, root), "utf8")).toBe(page(md));
    }
  });
  it("turns the Markdown the drafts use into HTML, escaped", () => {
    const { title, body } = mdToHtml("# T <x>\n\n> note\n\npara **b**\n\n- a\n- b\n\n| h | i |\n|---|---|\n| 1 | 2 |\n");
    expect(title).toBe("T <x>");
    expect(body).toContain("<h1>T &lt;x&gt;</h1>");
    expect(body).toContain("<blockquote>note</blockquote>");
    expect(body).toContain("<p>para <strong>b</strong></p>");
    expect(body).toContain("<ul>\n<li>a</li>\n<li>b</li>\n</ul>");
    expect(body).toContain("<th>h</th><th>i</th>");
    expect(body).toContain("<td>1</td><td>2</td>");
  });
});
