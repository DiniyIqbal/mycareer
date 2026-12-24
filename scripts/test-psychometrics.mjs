// Unit tests for psychometric questionnaire scoring. Run: npm run test:psychometrics
import {
  cleanAnswers, progress, questionText, readSnapshot, shownStatus, traitBand, traitScores,
} from "../src/lib/psychometrics/score.ts";

let failures = 0;
const ok = (cond, msg) => { console.log(`${cond ? "PASS" : "FAIL"}  ${msg}`); if (!cond) failures++; };

const q = (id, trait, reverse = false, text_ms = null) => ({ id, text_en: `Statement ${id}`, text_ms, trait, reverse });
const questions = [q("a", "Teamwork"), q("b", "Teamwork", true), q("c", "Composure"), q("d", " ")];

// cleanAnswers
const clean = cleanAnswers(questions, { a: 5, b: "2", c: 6, x: 3, d: 0, e: 2.5 });
ok(JSON.stringify(clean) === JSON.stringify({ a: 5, b: 2 }), "keeps whole answers 1–5 to known questions only");
ok(JSON.stringify(cleanAnswers(questions, null)) === "{}", "no answers from nothing");
ok(JSON.stringify(cleanAnswers(questions, [1, 2])) === "{}", "an array is not a set of answers");

// progress
ok(JSON.stringify(progress(questions, { a: 1, c: 3 })) === JSON.stringify({ answered: 2, total: 4, complete: false }), "counts answered statements");
ok(progress(questions, { a: 1, b: 1, c: 1, d: 1 }).complete, "complete when every statement is answered");
ok(!progress([], {}).complete, "an empty questionnaire is never complete");

// traitScores
const scores = traitScores(questions, { a: 5, b: 1, c: 2 });
ok(scores.map((s) => s.trait).join() === "Teamwork,Composure,General", "traits in order of first appearance; blank trait is General");
ok(scores[0].average === 5, "reverse statement is flipped (1 → 5), so 5 and 5 average 5");
ok(scores[0].answered === 2 && scores[0].statements === 2, "counts answered and total statements per trait");
ok(scores[1].average === 2, "single statement average");
ok(scores[2].average === null && scores[2].answered === 0, "unanswered trait has no average");
ok(traitScores([q("a", "T"), q("b", "T"), q("c", "T")], { a: 4, b: 4, c: 5 })[0].average === 4.3, "averages round to one decimal");
ok(traitScores([q("a", "T", true)], { a: 3 })[0].average === 3, "a neutral answer stays neutral when reversed");

// bands
ok(traitBand(1.5) === "lower" && traitBand(2.5) === "middle" && traitBand(3.5) === "middle" && traitBand(4) === "higher", "bands: <2.5 lower, >3.5 higher");

// status
const now = Date.parse("2026-12-24T10:00:00Z");
ok(shownStatus("sent", "2026-12-24T09:59:59Z", now) === "overdue", "open and past due is overdue");
ok(shownStatus("in_progress", "2026-12-25T00:00:00Z", now) === "in_progress", "open and not yet due keeps its status");
ok(shownStatus("submitted", "2026-12-01T00:00:00Z", now) === "submitted", "submitted is never overdue");
ok(shownStatus("waived", "2026-12-01T00:00:00Z", now) === "waived", "skipped is never overdue");

// snapshot
const snap = readSnapshot({ name: "Work style", questions: [q("a", "T"), { id: 1 }, null, "x"] });
ok(snap.name === "Work style" && snap.questions.length === 1 && snap.intro_en === "" && snap.name_ms === null, "reads a snapshot and drops malformed questions");
ok(readSnapshot(null).questions.length === 0 && readSnapshot("x").name === "Questionnaire", "an empty or broken snapshot is safe");

// language
ok(questionText(q("a", "T", false, "Kenyataan a"), "ms") === "Kenyataan a", "Malay text when given");
ok(questionText(q("a", "T"), "ms") === "Statement a", "falls back to English");

console.log(failures ? `\n${failures} FAILED` : "\nALL PASSED");
process.exit(failures ? 1 : 0);
