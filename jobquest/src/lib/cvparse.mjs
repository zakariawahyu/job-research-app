// jobquest/src/lib/cvparse.mjs — CV text -> profile derivation, a port of
// profile_from_cv.py + profile_lib.cv_text (PDF/DOCX/txt). Stdlib-free web
// stack: pdfjs-dist for PDF text, fflate for DOCX unzip. Every derived leaf
// carries {value, source, evidence}; nothing invented (the pipeline contract).

import { baseProfile, dedupCi, leaf } from "./profile.mjs";
import { norm } from "./core.mjs";
import { ATS_TERMS, TOOL_TERMS, LANGUAGES, DEFAULT_LEXICON } from "./lexicon.mjs";

const MONTHS = {
  january: 1, february: 2, march: 3, april: 4, may: 5, june: 6,
  july: 7, august: 8, september: 9, october: 10, november: 11, december: 12,
};
const MONTH_ALT = Object.keys(MONTHS).join("|");
const DATE_RANGE_RE = new RegExp(
  `(${MONTH_ALT})\\s+(\\d{4})\\s*[-\\u2013\\u2014]\\s*(?:(${MONTH_ALT})\\s+(\\d{4})|(Present|Sekarang|Now))`,
  "gi",
);
const TITLE_LINE_RE = new RegExp(
  "^([A-Z][^\\n]{2,60}?)\\s{3,}([A-Z][a-z]+\\s+\\d{4}\\s*[-\\u2013\\u2014]\\s*(?:[A-Z][a-z]+\\s+\\d{4}|Present))\\s*$",
  "gm",
);
const EMAIL_RE = /[A-Za-z0-9._%+\-]+@[A-Za-z0-9.\-]+\.[A-Za-z]{2,}/;
const PHONE_RE = /(?:\+62|62|0)[\s\-]?8[\d\s\-]{7,14}/;
const LINKEDIN_RE = /(?:https?:\/\/)?(?:[a-z]{2,3}\.)?linkedin\.com\/(?:in|pub)\/[A-Za-z0-9\-_%]+/i;
const NAME_RE = /^[A-Z][A-Za-z.'\- ]{3,60}$/;
const EDU_WORDS = ["university", "universitas", "institut", "politeknik", "college", "sekolah tinggi"];
const DEGREE_WORDS = ["bachelor", "master", "doctor", "diploma", "sarjana", "magister"];
const NOT_A_TITLE = ["university", "universitas", "institut", "politeknik", "college", "school"];

const STRONG_EXT_TERMS = new Set([
  "PIB", "PEB", "PPJK", "HS Code", "Customs Clearance", "Kepabeanan", "Ekspedisi",
  "EMKL", "Bill of Lading", "Delivery Order", "Freight Forwarding", "Export Import",
]);

function escapeRe(s) { return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"); }

function evidenceLine(text, needle) {
  if (!needle) return "";
  for (const ln of text.split("\n")) {
    if (ln.includes(needle)) return ln.trim();
  }
  return "";
}

// ---------------------------------------------------------------- text extraction

export async function extractText(buffer, filename) {
  const ext = (String(filename).match(/\.[A-Za-z0-9]+$/) || [""])[0].toLowerCase();
  if (ext === ".pdf") return await pdfText(buffer);
  if (ext === ".docx") return docxText(buffer);
  if (ext === ".txt" || ext === ".md" || ext === "") return buffer.toString("utf8");
  throw new Error(`tipe CV tidak didukung: ${ext || "(tanpa ekstensi)"} -- pakai .pdf, .docx, .txt, atau .md`);
}

async function pdfText(buffer) {
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  // Under a bundler (Next), the default workerSrc resolves into .next and 404s;
  // point it at the real file in node_modules (present in Vercel function bundles too).
  try {
    const { existsSync } = await import("node:fs");
    const { resolve } = await import("node:path");
    const { pathToFileURL } = await import("node:url");
    const cand = [
      "node_modules/pdfjs-dist/legacy/build/pdf.worker.mjs",
      "node_modules/pdfjs-dist/build/pdf.worker.mjs",
    ].map((p) => resolve(process.cwd(), p)).filter(existsSync);
    if (cand.length) pdfjs.GlobalWorkerOptions.workerSrc = pathToFileURL(cand[0]).href;
  } catch { /* pdfjs falls back to its fake worker */ }
  const doc = await pdfjs.getDocument({ data: new Uint8Array(buffer), useSystemFonts: true }).promise;
  const pages = [];
  for (let p = 1; p <= doc.numPages; p++) {
    const page = await doc.getPage(p);
    const content = await page.getTextContent();
    // Reconstruct pdftotext-style layout columns from x positions: the profile
    // regexes need the wide gap ("title\u003c3+ spaces\u003eJuly 2024 – Present")
    // that only the visual layout carries.
    const items = content.items
      .filter((it) => it.str != null)
      .map((it) => ({
        str: it.str,
        x: it.transform[4],
        y: it.transform[5],
        w: it.width || 0,
        size: Math.abs(it.height) || 10,
      }));
    const rows = new Map();
    for (const it of items) {
      if (!it.str.trim() && it.str.length <= 1) continue;
      let key = null;
      for (const y of rows.keys()) if (Math.abs(y - it.y) <= 2) { key = y; break; }
      if (key === null) { rows.set(it.y, [it]); continue; }
      rows.get(key).push(it);
    }
    const out = [];
    for (const y of [...rows.keys()].sort((a, b) => b - a)) {
      const row = rows.get(y).sort((a, b) => a.x - b.x);
      let line = "";
      let xEnd = null;
      let avgSize = 0;
      for (const it of row) {
        if (xEnd !== null) {
          const gap = it.x - xEnd;
          const n = gap > 1.5 ? Math.max(2, Math.round(gap / Math.max(4, avgSize * 0.5))) : 1;
          line += " ".repeat(Math.min(n, 40));
        }
        line += it.str;
        xEnd = it.x + (it.w || it.str.length * it.size * 0.5);
        avgSize = it.size;
      }
      out.push(line.trimEnd());
    }
    pages.push(out.join("\n"));
  }
  return pages.join("\f");
}

async function docxText(buffer) {
  const { unzipSync } = await import("fflate");
  const files = unzipSync(new Uint8Array(buffer));
  const xml = new TextDecoder().decode(files["word/document.xml"]);
  const withBreaks = xml
    .replace(/<\/w:p>/g, "\n")
    .replace(/<w:br\/>/g, "\n")
    .replace(/<w:tab\/>/g, "\t");
  return decodeEntities(withBreaks.replace(/<[^>]+>/g, "")).replace(/\xa0/g, " ").replace(/\r\n/g, "\n");
}

function decodeEntities(s) {
  return s
    .replace(/&lt;/g, "<").replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'")
    .replace(/&nbsp;/g, " ")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/&amp;/g, "&");
}

// ---------------------------------------------------------------- derivation

function deriveIdentity(text) {
  const candidate = {};
  const lines = text.split("\n").map((l) => l.trim()).filter(Boolean);

  let nameLine = "";
  for (const ln of lines.slice(0, 6)) {
    if (ln.includes("@") || ln.includes("|") || /\d/.test(ln)) continue;
    if (NAME_RE.test(ln) && ln.split(/\s+/).length >= 2 && ln === ln.toUpperCase()) {
      nameLine = ln;
      break;
    }
  }
  candidate.name = leaf(nameLine ? titleCase(nameLine) : null, nameLine ? "cv" : "user", nameLine || null);

  let m = EMAIL_RE.exec(text);
  candidate.email = leaf(m ? m[0] : null, m ? "cv" : "user", m ? m[0] : null);

  m = PHONE_RE.exec(text);
  const phone = m ? m[0].trim() : null;
  candidate.phone = leaf(phone, m ? "cv" : "user", phone);

  m = LINKEDIN_RE.exec(text);
  let linkedin = null;
  if (m) {
    linkedin = "https://" + m[0].split("://").pop();
    linkedin = linkedin.replace(/^https:\/\/(?:www\.)?/, "https://");
  }
  candidate.linkedin = leaf(linkedin, m ? "cv" : "user", m ? m[0] : null);
  return candidate;
}

function titleCase(s) {
  return s.toLowerCase().replace(/(^|[\s.\-'])([a-z])/g, (_, p, c) => p + c.toUpperCase());
}

function deriveTitles(text) {
  const titles = [];
  const lines = text.split("\n");
  const nameIdx = lines.findIndex((ln) => NAME_RE.test(ln.trim()) && ln.trim() === ln.trim().toUpperCase());
  for (const ln of lines.slice((nameIdx < 0 ? 0 : nameIdx) + 1, (nameIdx < 0 ? 0 : nameIdx) + 4)) {
    if (ln.includes("|")) {
      for (let part of ln.split("|")) {
        part = part.trim();
        if (part && !NOT_A_TITLE.some((w) => part.toLowerCase().includes(w))) {
          titles.push(leaf(part, "cv", ln.trim()));
        }
      }
      break;
    }
  }
  for (const m of text.matchAll(new RegExp(TITLE_LINE_RE.source, "gm"))) {
    const value = m[1].replace(/\s+/g, " ").trim();
    const low = value.toLowerCase();
    if (NOT_A_TITLE.some((w) => low.includes(w)) || DEGREE_WORDS.some((w) => low.includes(w))) continue;
    titles.push(leaf(value, "cv", m[0].trim()));
  }
  const out = [];
  const seen = new Set();
  for (const node of titles) {
    const key = norm(node.value);
    if (key && !seen.has(key)) { seen.add(key); out.push(node); }
  }
  return out;
}

function deriveMatches(text, table) {
  const found = [];
  for (const [canonical, patterns] of Object.entries(table)) {
    for (const pat of patterns) {
      const m = new RegExp(pat, "g").exec(text);
      if (m) {
        found.push(leaf(canonical, "cv", evidenceLine(text, m[0])));
        break;
      }
    }
  }
  return found;
}

function deriveEmployers(text) {
  // Company name on the line right after each work-experience title line.
  const out = [];
  const seen = new Set();
  for (const m of text.matchAll(new RegExp(TITLE_LINE_RE.source, "gm"))) {
    const title = m[1].toLowerCase();
    if (NOT_A_TITLE.some((w) => title.includes(w)) || DEGREE_WORDS.some((w) => title.includes(w))) continue;
    const rest = text.slice(m.index + m[0].length);
    const nxt = (rest.split("\n").map((l) => l.trim()).filter(Boolean)[0]) || "";
    if (!nxt || nxt.includes("@") || nxt.includes("|")) continue;
    const company = nxt.split(/\s{2,}/)[0].trim();
    const low = company.toLowerCase();
    if (company.length < 3 || NOT_A_TITLE.some((w) => low.includes(w)) || DEGREE_WORDS.some((w) => low.includes(w))) continue;
    const key = norm(company);
    if (key && !seen.has(key)) { seen.add(key); out.push(leaf(company, "cv", nxt)); }
  }
  return out;
}

function cleanLine(ln) { return ln.replace(/\s{2,}.*$/, "").trim(); }

function deriveEducation(text) {
  const lines = text.split("\n");
  let degree = ""; let uni = "";
  let degreeIdx = -1; let uniIdx = -1;
  for (let i = 0; i < lines.length; i++) {
    const low = lines[i].toLowerCase();
    if (!uni && EDU_WORDS.some((w) => low.includes(w))) { uni = cleanLine(lines[i]); uniIdx = i; }
    if (!degree && DEGREE_WORDS.some((w) => low.includes(w))) { degree = cleanLine(lines[i]); degreeIdx = i; }
  }
  if (!uni && !degree) return leaf(null, "user", null);
  let dates = "";
  for (const idx of [degreeIdx, uniIdx, degreeIdx - 1, uniIdx + 1, uniIdx - 1, degreeIdx + 1]) {
    if (idx >= 0 && idx < lines.length) {
      const m = new RegExp(DATE_RANGE_RE.source, "i").exec(lines[idx]);
      if (m) { dates = m[0].trim(); break; }
    }
  }
  let value = [degree, uni].filter(Boolean).join(", ");
  if (dates) value = `${value} (${dates})`;
  const ev = [degree ? evidenceLine(text, degree) : "", uni ? evidenceLine(text, uni) : ""]
    .filter(Boolean).join(" | ");
  return leaf(value, "cv", ev);
}

function employmentSpans(text, today) {
  // Dates read from job-title lines only, so the EDUCATION range never leaks in.
  const spans = [];
  for (const m of text.matchAll(new RegExp(TITLE_LINE_RE.source, "gm"))) {
    const title = m[1].toLowerCase();
    if (NOT_A_TITLE.some((w) => title.includes(w)) || DEGREE_WORDS.some((w) => title.includes(w))) continue;
    const d = new RegExp(DATE_RANGE_RE.source, "i").exec(m[2]);
    if (!d) continue;
    const start = parseInt(d[2], 10) * 12 + MONTHS[d[1].toLowerCase()];
    let end;
    if (d[5]) end = today.getFullYear() * 12 + today.getMonth() + 1;
    else end = parseInt(d[4], 10) * 12 + MONTHS[d[3].toLowerCase()];
    spans.push([start, end, d[0].trim()]);
  }
  return spans;
}

function deriveExperience(text, today = new Date()) {
  const spans = employmentSpans(text, today);
  if (!spans.length) return leaf(0, "derived", "tidak ada rentang tanggal kerja yang terbaca di CV");
  spans.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const merged = [];
  for (const [start, end] of spans) {
    if (merged.length && start <= merged[merged.length - 1][1]) {
      merged[merged.length - 1][1] = Math.max(merged[merged.length - 1][1], end);
    } else merged.push([start, end]);
  }
  const total = merged.reduce((s, [a, b]) => s + (b - a), 0);
  const years = Math.floor(total / 12);
  const seen = new Set();
  const shown = [];
  for (const [, , raw] of spans) {
    const key = raw.replace(/\s+/g, " ");
    if (!seen.has(key)) { seen.add(key); shown.push(key); }
  }
  const evidence =
    `rentang tanggal kerja di CV: ${shown.join(" + ")} -> digabung (rentang tumpang tindih/` +
    `bulan berjalan dihitung sekali) = ${total} bulan; ${total} // 12 = ${years} tahun`;
  return leaf(years, "derived", evidence);
}

function deriveLanguages(text) {
  const out = [];
  for (const name of LANGUAGES) {
    const m = new RegExp("\\b" + escapeRe(name) + "\\b").exec(text);
    if (!m) continue;
    const line = evidenceLine(text, m[0]);
    let level = "";
    const mm = new RegExp(escapeRe(name) + "\\s*[\u2014:-]\\s*([A-Za-z]+)").exec(line || text);
    if (mm) level = mm[1];
    out.push(leaf(level ? `${name} \u2014 ${level}` : name, "cv", line || text));
  }
  return out;
}

function deriveSeniority(titles, lexLevels) {
  const joined = titles.map((t) => norm(t.value)).join(" | ");
  for (const [level, terms] of [["manager", lexLevels.manager], ["supervisor", lexLevels.supervisor], ["staff", lexLevels.staff]]) {
    const hit = terms.find((t) => joined.includes(t));
    if (hit) {
      return { value: level, source: "derived", evidence: `judul CV cocok '${hit.trim()}' di level_${level}` };
    }
  }
  return { value: "staff", source: "derived", evidence: "tidak ada penanda level eksplisit; asumsi staff" };
}

export async function buildProfileFromCv(buffer, filename, sha256) {
  const text = await extractText(buffer, filename);
  const pages = Math.max(1, text.split("\f").filter((p) => p.trim()).length);
  const titles = deriveTitles(text);
  const ats = deriveMatches(text, ATS_TERMS);
  const cvPhrases = [...titles.map((t) => t.value), ...ats.map((a) => a.value)];

  const profile = baseProfile({ cvSha256: sha256, cvPagesValue: pages, cvPhrases });
  profile.source.cv_path = filename;

  profile.candidate = deriveIdentity(text);
  profile.role.titles = titles;
  profile.role.employers = deriveEmployers(text);
  profile.role.ats_terms = ats;
  profile.role.tool_terms = deriveMatches(text, TOOL_TERMS);
  profile.role.education = deriveEducation(text);
  profile.role.languages = deriveLanguages(text);
  profile.role.experience_years = deriveExperience(text);
  profile.role.seniority = deriveSeniority(titles, profile.level);

  const strongExt = ats.filter((a) => STRONG_EXT_TERMS.has(a.value)).map((a) => a.value.toLowerCase());
  profile.role.strong_keywords = dedupCi([...profile.role.strong_keywords, ...strongExt]);

  // Pre-seed the user-owned fields with the proven EXIM defaults (still source
  // "user", still editable) so confirming takes one click instead of typing
  // 29 suburbs. Validation only requires non-empty values.
  profile.geo = {
    cities: [...DEFAULT_LEXICON.allowlist_cities],
    suburbs: [...DEFAULT_LEXICON.allowlist_suburbs],
    other_cities: [...DEFAULT_LEXICON.dki_cities],
    exclude_patterns: [
      "cakung", "cikarang", "karawang", "bekasi", "tangerang", "serang", "cilegon", "bogor", "depok", "pulogadung",
    ],
    source: "user",
  };
  profile.salary = {
    min: DEFAULT_LEXICON.salary_band.min,
    max: DEFAULT_LEXICON.salary_band.max,
    max_reasonable: DEFAULT_LEXICON.salary_band.max_reasonable,
    currency: "IDR",
    source: "user",
  };
  return profile;
}
