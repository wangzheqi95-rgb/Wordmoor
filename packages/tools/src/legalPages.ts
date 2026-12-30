/**
 * Privacy policy and terms as pages the title screen links to (launch checklist): docs/legal/*.md -> client
 * public/legal/*.html. Run after editing the drafts: npx tsx packages/tools/src/legalPages.ts
 * Only the Markdown the drafts use: headings, paragraphs, lists, tables, quotes, **bold**.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../../../", import.meta.url));
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const inline = (s: string) => esc(s).replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>");

export function mdToHtml(md: string): { title: string; body: string } {
  const out: string[] = [];
  let title = "", list: "ul" | "ol" | null = null, table: string[][] | null = null, para: string[] = [];
  const flushPara = () => { if (para.length) out.push(`<p>${inline(para.join(" "))}</p>`); para = []; };
  const flushList = () => { if (list) out.push(`</${list}>`); list = null; };
  const flushTable = () => {
    if (!table) return;
    const [head, , ...rows] = table;
    out.push(`<table><thead><tr>${head.map((c) => `<th>${inline(c)}</th>`).join("")}</tr></thead><tbody>${rows.map((r) => `<tr>${r.map((c) => `<td>${inline(c)}</td>`).join("")}</tr>`).join("")}</tbody></table>`);
    table = null;
  };
  const flush = () => { flushPara(); flushList(); flushTable(); };
  for (const raw of md.split("\n")) {
    const line = raw.trimEnd();
    let m: RegExpMatchArray | null;
    if (!line.trim()) { flush(); continue; }
    if ((m = line.match(/^(#{1,3})\s+(.*)$/))) { flush(); if (!title) title = m[2]; out.push(`<h${m[1].length}>${inline(m[2])}</h${m[1].length}>`); continue; }
    if (line.startsWith("|")) { flushPara(); flushList(); (table ??= []).push(line.replace(/^\||\|$/g, "").split("|").map((c) => c.trim())); continue; }
    if ((m = line.match(/^>\s?(.*)$/))) { flush(); out.push(`<blockquote>${inline(m[1])}</blockquote>`); continue; }
    if ((m = line.match(/^(-|\d+\.)\s+(.*)$/))) {
      flushPara(); flushTable();
      const kind = m[1] === "-" ? "ul" : "ol";
      if (list !== kind) { flushList(); out.push(`<${kind}>`); list = kind; }
      out.push(`<li>${inline(m[2])}</li>`);
      continue;
    }
    flushList(); flushTable(); para.push(line.trim());
  }
  flush();
  return { title, body: out.join("\n") };
}

export function page(md: string, lang = "zh-Hant"): string {
  const { title, body } = mdToHtml(md);
  return `<!DOCTYPE html>
<html lang="${lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<style>
body{margin:0;background:#2b1d33;color:#efe6c8;font:16px/1.7 system-ui,-apple-system,"Noto Sans TC",sans-serif}
main{max-width:760px;margin:0 auto;padding:24px 20px 60px}
h1{color:#f5b453;font-size:1.6em;line-height:1.3}h2{color:#f5b453;font-size:1.2em;margin-top:1.8em}
blockquote{margin:0 0 1em;padding:8px 14px;border-left:4px solid #8c6a3f;background:#3a2944;color:#d9ccb0}
table{border-collapse:collapse;width:100%;font-size:.92em;margin:1em 0}th,td{border:1px solid #5c4a66;padding:6px 8px;text-align:left;vertical-align:top}
th{background:#3a2944}th,td{min-width:4.5em}a{color:#f5b453}
</style></head><body><main>
${body}
</main></body></html>
`;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  // zh-Hant is the reference text; English (docs/legal/*.en.md) is for players whose UI is not Chinese
  for (const name of ["privacy", "terms"]) for (const [suffix, lang] of [["", "zh-Hant"], [".en", "en"]]) {
    writeFileSync(`${root}packages/client/public/legal/${name}${suffix}.html`, page(readFileSync(`${root}docs/legal/${name}${suffix}.md`, "utf8"), lang));
    console.log("wrote", `legal/${name}${suffix}.html`);
  }
}
