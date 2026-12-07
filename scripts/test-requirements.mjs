// Unit tests for job requirements and the candidate scorecard. Run: npm run test:requirements
import { matchResume } from "../src/lib/resume/keywords.ts";
import { buildScorecard, findEducation, findExperience, findLanguages, readRequirements } from "../src/lib/resume/requirements.ts";

let failures = 0;
const ok = (cond, msg) => { console.log(`${cond ? "PASS" : "FAIL"}  ${msg}`); if (!cond) failures++; };
const NOW = new Date(Date.UTC(2026, 11, 7)); // 7 Dec 2026

const siti = `SITI AMINAH BINTI AHMAD
Kuala Lumpur | 012-345 6789

PROFILE
Customer service professional with 6 years of experience.

WORK EXPERIENCE
Customer Service Executive, Maju Sdn Bhd
Jan 2022 – Present
Customer Service Assistant, Bina Retail
Mac 2019 - Dis 2021

EDUCATION
Bachelor of Business Administration (Hons), UiTM
2015 – 2019
SPM, SMK Taman Melawati, 2014

LANGUAGES
Bahasa Melayu (native), English (fluent), Mandarin (basic)`;

// Experience from the work-history section only (education dates ignored)
let e = findExperience(siti, NOW);
ok(e.source === "dates" && e.years === 7.8, `experience from dates, Malay months, "Present" (Mar 2019–Dec 2021 + Jan 2022–Dec 2026 = 7.8, got ${e.years})`);
ok(!e.evidence.some((l) => l.includes("2015")), "education dates are not counted as work");
e = findExperience("Experience\n2018 - 2020\n2019 – 2021", NOW);
ok(e.years === 3, `overlapping jobs counted once (2018–2021 = 3, got ${e.years})`);
e = findExperience("Pengalaman Kerja\n03/2020 - 08/2020", NOW);
ok(e.years === 0.5, `numeric months 03/2020–08/2020 = 0.5 years (got ${e.years})`);
e = findExperience("No headings here.\nWorked 2020 to 2023 at Acme.\nEducation\nDiploma 2017 - 2019", NOW);
ok(e.years === 3, `without a work heading: dates outside education count (got ${e.years})`);
e = findExperience("Summary\nOver 5+ years of relevant experience in retail.", NOW);
ok(e.years === 5 && e.source === "stated", `stated "5+ years of relevant experience" used when there are no dates (${e.years}, ${e.source})`);
e = findExperience("Ringkasan\nSaya mempunyai pengalaman kerja selama 4 tahun.", NOW);
ok(e.years === 4, `Malay statement "pengalaman kerja selama 4 tahun" (got ${e.years})`);
ok(findExperience("Experience\nJan 2030 - Present", NOW).years === null, "future dates ignored");
ok(findExperience("Experience\nCall 012-345 6789 or +60 3-2019 2020", NOW).years === null, "phone numbers are not taken as dates");
ok(findExperience("", NOW).years === null, "empty CV: no experience found");

// Education
ok(findEducation(siti).level === "degree", "Bachelor (Hons) → degree, not the SPM line");
ok(findEducation("Ijazah Sarjana Muda Sains Komputer, UKM").level === "degree", "Sarjana Muda → degree (not master)");
ok(findEducation("Sarjana Pentadbiran Perniagaan, UUM").level === "master", "Sarjana → master");
ok(findEducation("MBA, University of Malaya").level === "master", "MBA → master");
ok(findEducation("Diploma in Accounting, Politeknik").level === "diploma", "Diploma");
ok(findEducation("STPM 2018, Matriculation").level === "stpm", "STPM / Matriculation");
ok(findEducation("SPM 2015: 8A").level === "spm", "SPM");
ok(findEducation("PhD in Chemistry").level === "phd", "PhD");
ok(findEducation("Scrum Master certified").level === null, "'Scrum Master' is not a master's degree");
ok(findEducation("Worked at a hotel.").level === null, "no qualification → not found");

// Languages (English and Malay names)
let l = findLanguages(siti, ["Bahasa Melayu", "English", "Tamil"]);
ok(l.found.join() === "Bahasa Melayu,English" && l.missing.join() === "Tamil", "languages found and missing");
ok(findLanguages("Bahasa: Melayu, Inggeris", ["Bahasa Melayu", "English"]).found.length === 2, "Malay names: Melayu, Inggeris");
ok(findLanguages("Fluent in Chinese", ["Mandarin"]).found.length === 1, "Chinese counts as Mandarin");
ok(findLanguages("Lives in Malaysia", ["Bahasa Melayu"]).found.length === 0, "'Malaysia' is not the Malay language");
ok(findLanguages("Speaks Iban", ["Iban | Bahasa Iban"]).found.length === 1, "custom language with alternatives");

// Requirements stored on the job
ok(Object.keys(readRequirements({ experience: { years: 3, required: true }, junk: 1 })).join() === "experience", "stored requirements read; extra fields ignored");
ok(Object.keys(readRequirements({ experience: { years: -1, required: true } })).length === 0, "invalid stored requirements ignored");

// Scorecard
const keywords = [{ term: "customer service", weight: 3, required: true }, { term: "Excel", weight: 2, required: false }];
const kw = matchResume(siti, keywords); // customer service found, Excel missing → 60%
const req = { experience: { years: 5, required: true }, education: { level: "diploma", required: false }, languages: { names: ["Bahasa Melayu", "English", "Tamil"], required: false } };
let card = buildScorecard(siti, req, kw, keywords.length, NOW);
// skills 0.6×40 + exp 1×25 + edu 1×20 + lang (2/3)×15 = 24+25+20+10 = 79
ok(card.overall === 79, `overall score weights the parts (want 79, got ${card.overall})`);
ok(card.parts.map((p) => `${p.key}:${p.status}`).join() === "skills:partly,experience:met,education:met,languages:partly", `part results (${card.parts.map((p) => `${p.key}:${p.status}`).join()})`);
ok(card.missingMustHaves.length === 0, "no must-haves missing");
card = buildScorecard(siti, { experience: { years: 10, required: true }, education: { level: "master", required: true } }, null, 0, NOW);
ok(card.parts[0].status === "partly" && card.parts[1].status === "partly", "7.8 of 10 years → partly; degree vs master → partly (one level below)");
ok(card.missingMustHaves.join() === "10 years experience,Master's degree", `must-haves not met are listed (${card.missingMustHaves.join(" / ")})`);
card = buildScorecard("Hello", { experience: { years: 2, required: false } }, null, 0, NOW);
ok(card.parts[0].status === "unknown" && card.overall === 0, "no dates in CV → 'not found', scores 0");
card = buildScorecard(siti, {}, kw, keywords.length, NOW);
ok(card.overall === kw.score && card.parts.length === 1, "keywords only → overall equals the keyword score (as before)");
ok(buildScorecard(siti, {}, null, 0, NOW).parts.length === 0, "nothing set → empty scorecard");

console.log(failures ? `\n${failures} FAILED` : "\nALL PASSED");
process.exit(failures ? 1 : 0);
