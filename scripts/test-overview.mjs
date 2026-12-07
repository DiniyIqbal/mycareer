// Unit tests for the dashboard resume-score overview. Run: npm run test:overview
import { bandOf, buildOverview } from "../src/lib/resume/overview.ts";

let failures = 0;
const ok = (cond, msg) => { console.log(`${cond ? "PASS" : "FAIL"}  ${msg}`); if (!cond) failures++; };

// A scorecard with only what the overview reads.
const card = (overall, missing = [], required = true) =>
  ({ overall, missingMustHaves: missing, parts: [{ key: "skills", required }], experienceYears: null, education: null });
const app = (id, jobId, name, stageKind, state, c = null) =>
  ({ id, jobId, candidateId: `c-${id}`, name, stageKind, stageName: stageKind === "new" ? "New" : stageKind, state, card: c });

const jobs = [
  { id: "j1", title: "Customer Service", location: "KL", hasCriteria: true },
  { id: "j2", title: "Accounts Clerk", location: null, hasCriteria: true },
  { id: "j3", title: "Driver", location: "Shah Alam", hasCriteria: false },
];
const apps = [
  app("a1", "j1", "Siti", "new", "done", card(100)),
  app("a2", "j1", "Lim", "new", "done", card(88, ["Bahasa Melayu"])),
  app("a3", "j1", "Ahmad", "under_review", "done", card(36, ["customer service", "English"])),
  app("a4", "j1", "Farah", "interview", "done", card(92)),          // scored, but past review: not a "top match"
  app("a5", "j1", "Raj", "new", "pending"),                         // CV not read yet
  app("a6", "j2", "Mei", "new", "done", card(55, [], false)),        // job without must-haves
  app("a7", "j2", "Tan", "new", "empty"),                           // scanned CV
  app("a8", "j2", "Ali", "rejected", "failed"),
  app("a9", "j3", "Hafiz", "new", "pending"),                       // job without criteria: ignored
  app("a10", "j2", "Nora", "new", "none"),                          // no CV file
];

const o = buildOverview(jobs, apps);
ok(bandOf(70) === "high" && bandOf(69) === "mid" && bandOf(40) === "mid" && bandOf(39) === "low", "bands: 70+ high, 40–69 mid, under 40 low");
ok(o.scored === 5, "5 CVs scored across jobs with criteria");
ok(o.average === 74, `average match 74% ((100+88+36+92+55)/5 = 74.2) — got ${o.average}`);
ok(o.median === 88, `median 88% — got ${o.median}`);
ok(o.bands.high === 3 && o.bands.mid === 1 && o.bands.low === 1, "overall spread 3 high / 1 mid / 1 low");
ok(o.mustHave.scored === 4 && o.mustHave.met === 2, "2 of 4 meet all must-haves (job without must-haves not counted)");
ok(o.unread === 1, "1 CV not read yet (job without criteria not counted)");
ok(o.unreadable === 2, "2 CVs with no readable text (empty + failed)");
ok(o.jobsWithoutCriteria.length === 1 && o.jobsWithoutCriteria[0].id === "j3", "Driver has no requirements");

const [j1, j2, j3] = o.jobs;
ok(o.jobs.map((j) => j.id).join() === "j1,j2,j3", "jobs keep their order");
ok(j1.applicants === 5 && j1.scored === 4 && j1.average === 79 && j1.median === 90, `Customer Service: 5 applicants, 4 scored, avg 79, median 90 — got ${j1.average}/${j1.median}`);
ok(j1.mustHave.scored === 4 && j1.mustHave.met === 2 && j1.unread === 1, "Customer Service: 2 of 4 must-haves, 1 unread");
ok(j2.scored === 1 && j2.mustHave.scored === 0 && j2.unreadable === 2 && j2.applicants === 4, "Accounts Clerk: 1 scored, no must-haves, 2 unreadable");
ok(j3.scored === 0 && j3.average === null && j3.unread === 0 && j3.applicants === 1, "Driver: no criteria, nothing scored or flagged");

ok(o.top.map((t) => t.name).join() === "Siti,Lim,Mei,Ahmad", `top matches: review stages only, best first — got ${o.top.map((t) => t.name).join()}`);
ok(o.top[0].jobTitle === "Customer Service" && o.top[0].candidateId === "c-a1" && o.top[0].stageName === "New", "top match carries job, candidate link and stage");
ok(o.top[1].missingMustHaves.join() === "Bahasa Melayu", "top match carries missing must-haves");
ok(buildOverview(jobs, apps, 2).top.length === 2, "top list is capped");

// Ties: meeting every must-have ranks first, then by name.
const tie = buildOverview([jobs[0]], [
  app("b1", "j1", "Zara", "new", "done", card(80)),
  app("b2", "j1", "Adam", "new", "done", card(80, ["English"])),
  app("b3", "j1", "Bella", "new", "done", card(80)),
]);
ok(tie.top.map((t) => t.name).join() === "Bella,Zara,Adam", `ties: all must-haves first, then name — got ${tie.top.map((t) => t.name).join()}`);

const empty = buildOverview([], []);
ok(empty.scored === 0 && empty.average === null && empty.median === null && empty.top.length === 0 && empty.jobs.length === 0, "no jobs: empty overview");

console.log(failures ? `\n${failures} FAILED` : "\nALL PASSED");
process.exit(failures ? 1 : 0);
