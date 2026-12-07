// Unit tests for resume keyword matching. Run: npm run test:keywords
// (Node 22.18+/24 runs the TypeScript module directly.)
import { alternatives, highlight, matchResume, median, readKeywords, suggestKeywords } from "../src/lib/resume/keywords.ts";

let failures = 0;
const ok = (cond, msg) => { console.log(`${cond ? "PASS" : "FAIL"}  ${msg}`); if (!cond) failures++; };
const kw = (term, weight = 1, required = false) => ({ term, weight, required });

const cv = `Siti Aminah
Skills: Microsoft Excel, SQL (MySQL), JavaScript, C++ and C#, .NET
Experience: 3 years as Customer
Service executive. Full-time. Has a valid driving licence.
Bahasa: fasih Bahasa Melayu dan English`;

ok(alternatives("SQL | MySQL").join() === "SQL,MySQL", "| separates alternatives");
ok(matchResume(cv, [kw("excel")]).matched.length === 1, "matching ignores capitalisation");
ok(matchResume(cv, [kw("Java")]).matched.length === 0, "whole words only: Java does not match JavaScript");
ok(matchResume(cv, [kw("C++")]).matched.length === 1 && matchResume(cv, [kw("C#")]).matched.length === 1, "symbols: C++ and C#");
ok(matchResume(cv, [kw(".NET")]).matched.length === 1, "leading dot: .NET");
ok(matchResume(cv, [kw("customer service")]).matched.length === 1, "phrases match across a line break");
ok(matchResume(cv, [kw("full time")]).matched.length === 1, "space matches a hyphen (full-time)");
ok(matchResume(cv, [kw("Postgres | MySQL")]).matched.length === 1, "any alternative counts");
ok(matchResume(cv, [kw("lesen memandu | driving licence")]).matched.length === 1, "Malay or English alternative");
ok(matchResume(cv, [kw("a.b*c(")]).matched.length === 0, "regex characters are treated literally");

const r = matchResume(cv, [kw("Excel", 3, true), kw("SQL", 2), kw("Python", 1, true), kw("Tableau", 2)]);
ok(r.score === 63, `score is the share of weight found (5 of 8 → 63, got ${r.score})`);
ok(r.mustHaves.met === 1 && r.mustHaves.total === 2, "must-haves counted");
ok(r.missing.map((k) => k.term).join() === "Python,Tableau", "missing keywords listed");
ok(matchResume("", [kw("Excel")]).score === 0 && matchResume(cv, []).score === 0, "empty text or no keywords → 0");
ok(matchResume("excel EXCEL Excel", [kw("Excel")]).matched[0].count === 3, "occurrences are counted");

const segs = highlight("Uses SQL and MySQL daily", [kw("SQL"), kw("MySQL")]);
ok(segs.map((s) => s.text).join("") === "Uses SQL and MySQL daily", "highlighting keeps the text intact");
ok(segs.filter((s) => s.keyword !== undefined).map((s) => `${s.text}:${s.keyword}`).join() === "SQL:0,MySQL:1", "each match marked with its keyword");
const overlap = highlight("customer service team", [kw("service"), kw("customer service")]);
ok(overlap.filter((s) => s.keyword !== undefined).length === 1 && overlap.find((s) => s.keyword !== undefined).text === "customer service",
  "overlapping matches keep the longer one");
ok(highlight("<script>alert(1)</script> SQL", [kw("SQL")])[0].text === "<script>alert(1)</script> ", "text is passed through as text (React escapes it)");

ok(readKeywords([{ term: "x", weight: 9, required: false }]).length === 0 && readKeywords("nope").length === 0, "malformed stored keywords are ignored");
const sugg = suggestKeywords("## Requirements\n- **3 years** in **customer service**\n- SQL and AutoCAD, C++\n- SPM", [kw("SQL")]);
ok(sugg.includes("customer service") && sugg.includes("AutoCAD") && sugg.includes("C++") && sugg.includes("SPM") && !sugg.includes("SQL"),
  `suggestions from bold text and acronyms, minus existing (${sugg.join(", ")})`);
ok(median([5, 1, 3]) === 3 && median([1, 2, 3, 4]) === 3 && median([]) === 0, "median");

console.log(failures ? `\n${failures} FAILED` : "\nALL PASSED");
process.exit(failures ? 1 : 0);
