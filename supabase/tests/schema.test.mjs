// Applies every migration to an in-memory Postgres (PGlite) with stubbed
// Supabase auth/storage objects, then checks tenant isolation, RLS and the
// pipeline triggers. Run: npm run test:db  (no Docker needed)
import { PGlite } from '@electric-sql/pglite';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const migrationsDir = join(dirname(fileURLToPath(import.meta.url)), '..', 'migrations');
const migration = readdirSync(migrationsDir).filter(f => f.endsWith('.sql')).sort()
  .map(f => readFileSync(join(migrationsDir, f), 'utf8')).join('\n');
const db = new PGlite();

const stubs = `
create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
create schema auth; create schema storage; create schema extensions;
create table auth.users (id uuid primary key, email text, raw_user_meta_data jsonb default '{}');
create function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
grant usage on schema auth to anon, authenticated; grant execute on function auth.uid() to anon, authenticated;
create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
create publication supabase_realtime;
-- Like current Supabase projects: no default table grants to API roles, so
-- the migrations must grant explicitly.
revoke all on schema public from public;
`;

let failures = 0;
const ok = (cond, msg) => { console.log(`${cond ? 'PASS' : 'FAIL'}  ${msg}`); if (!cond) failures++; };
const as = async (role, uid, fn) => {
  await db.exec(`reset role; select set_config('request.jwt.claim.sub', '${uid ?? ''}', false); set role ${role};`);
  try { return await fn(); } finally { await db.exec('reset role;'); }
};
const one = async (sql, params) => (await db.query(sql, params)).rows;

await db.exec(stubs);
await db.exec(migration);
console.log('PASS  migration applied');

const A = '11111111-1111-1111-1111-111111111111';
const B = '22222222-2222-2222-2222-222222222222';
const HM = '33333333-3333-3333-3333-333333333333';
await db.exec(`insert into auth.users(id,email,raw_user_meta_data) values
  ('${A}','a@acme.test','{"full_name":"Aisha"}'),('${B}','b@other.test','{}'),('${HM}','hm@acme.test','{}')`);

const [{ create_organisation: orgA }] = await as('authenticated', A, () =>
  one(`select public.create_organisation('Acme Sdn Bhd','acme')`));
const [{ create_organisation: orgB }] = await as('authenticated', B, () =>
  one(`select public.create_organisation('Other Co','other-co')`));
ok(orgA && orgB, 'create_organisation works for two tenants');

const stages = await one(`select kind, id from pipeline_stages where org_id=$1 order by position`, [orgA]);
ok(stages.length === 8, `8 stages seeded (${stages.map(s => s.kind).join(',')})`);
const stage = Object.fromEntries(stages.map(s => [s.kind, s.id]));

// HR creates a draft job under RLS
const [{ id: jobId }] = await as('authenticated', A, () =>
  one(`insert into jobs(org_id,title,location) values ($1,'Customer Service Executive','Kuala Lumpur') returning id`, [orgA]));
const [{ id: draftId }] = await as('authenticated', A, () =>
  one(`insert into jobs(org_id,title) values ($1,'Draft role') returning id`, [orgA]));
ok(!!jobId, 'recruiter can create job under RLS');

let denied = false;
try { await as('authenticated', B, () => one(`insert into jobs(org_id,title) values ($1,'x')`, [orgA])); } catch { denied = true; }
ok(denied, 'other tenant cannot create job in org A');

await as('authenticated', A, () => one(`update jobs set status='published', published_at=now() where id=$1`, [jobId]));

const anonJobs = await as('anon', null, () => one(`select id, title from jobs`));
ok(anonJobs.length === 1 && anonJobs[0].id === jobId, 'anon sees only the published job');
let anonSettings = false;
try { await as('anon', null, () => one(`select settings from organisations`)); anonSettings = true; } catch {}
ok(!anonSettings, 'anon cannot read organisation settings column');
let anonCreatedBy = false;
try { await as('anon', null, () => one(`select created_by from jobs`)); anonCreatedBy = true; } catch {}
ok(!anonCreatedBy, 'anon cannot read jobs.created_by');

const otherSees = await as('authenticated', B, () => one(`select id from jobs where org_id=$1`, [orgA]));
ok(otherSees.length === 0, 'other tenant sees no org A jobs');

// Server (service role / superuser) writes an application
const [{ id: candId }] = await one(`insert into candidates(org_id,email,full_name) values ($1,'jane@mail.test','Jane') returning id`, [orgA]);
const [{ id: appId }] = await one(`insert into applications(org_id,job_id,candidate_id,stage_id) values ($1,$2,$3,$4) returning id`,
  [orgA, jobId, candId, stage.new]);
ok((await one(`select 1 from stage_history where application_id=$1`, [appId])).length === 1, 'insert writes stage_history');

let closedRejected = false;
try { await one(`insert into applications(org_id,job_id,candidate_id,stage_id) values ($1,$2,$3,$4)`, [orgA, draftId, candId, stage.new]); }
catch (e) { closedRejected = /not accepting/.test(e.message); }
ok(closedRejected, 'draft job rejects applications (DB guard)');

let crossTenant = false;
try { await one(`insert into applications(org_id,job_id,candidate_id,stage_id) values ($1,$2,$3,$4)`, [orgB, jobId, candId, stage.new]); }
catch { crossTenant = true; }
ok(crossTenant, 'composite FK blocks cross-tenant application');

// Stage changes under RLS
await as('authenticated', A, () => one(`update applications set stage_id=$1, rejection_reason='Missing licence' where id=$2`, [stage.rejected, appId]));
let msgs = await one(`select status, template_key, send_after > now() + interval '47 hours' as delayed from messages where application_id=$1`, [appId]);
ok(msgs.length === 1 && msgs[0].template_key === 'rejected' && msgs[0].delayed, 'Rejected queues 48h-delayed rejection email');
const hist = await one(`select changed_by, reason from stage_history where application_id=$1 order by id desc limit 1`, [appId]);
ok(hist[0].changed_by === A && hist[0].reason === 'Missing licence', 'history records actor and reason');
ok((await one(`select first_action_at is not null as v from applications where id=$1`, [appId]))[0].v, 'first_action_at set');

await as('authenticated', A, () => one(`update applications set stage_id=$1 where id=$2`, [stage.interview, appId]));
msgs = await one(`select template_key, status from messages where application_id=$1 order by created_at, template_key`, [appId]);
ok(msgs.some(m => m.template_key === 'rejected' && m.status === 'cancelled'), 'moving on cancels pending rejection (undo window)');
ok(msgs.some(m => m.template_key === 'interview_invite' && m.status === 'queued'), 'Interview queues invite');

// Paused automations
await one(`update jobs set automations_paused=true where id=$1`, [jobId]);
const before = (await one(`select count(*)::int n from messages`))[0].n;
await one(`update applications set stage_id=$1 where id=$2`, [stage.offer, appId]);
ok((await one(`select count(*)::int n from messages`))[0].n === before, 'paused job sends no automations');

// Hiring manager visibility
await one(`insert into members(org_id,user_id,role,email) values ($1,$2,'hiring_manager','hm@acme.test')`, [orgA, HM]);
ok((await as('authenticated', HM, () => one(`select id from applications`))).length === 0, 'unassigned HM sees no applications');
await one(`insert into job_assignments(org_id,job_id,user_id) values ($1,$2,$3)`, [orgA, jobId, HM]);
ok((await as('authenticated', HM, () => one(`select id from applications`))).length === 1, 'assigned HM sees the application');
ok((await as('authenticated', HM, () => one(`select id from candidates`))).length === 1, 'assigned HM sees the candidate');
const hmUpdate = await as('authenticated', HM, () => one(`update applications set stage_id=$1 where id=$2 returning id`, [stage.hired, appId]));
ok(hmUpdate.length === 0, 'HM cannot move stages');
ok((await as('authenticated', HM, () => one(`select id from audit_log`))).length === 0, 'HM cannot read audit log');

// Notes
await as('authenticated', HM, () => one(`insert into notes(org_id,application_id,author_id,body) values ($1,$2,$3,'Strong')`, [orgA, appId, HM]));
ok((await as('authenticated', B, () => one(`select id from notes`))).length === 0, 'other tenant cannot read notes');

// Audit log append-only
await one(`insert into audit_log(org_id,actor_id,action,entity) values ($1,$2,'resume.view','candidate_file')`, [orgA, A]);
let immutable = false;
try { await one(`delete from audit_log`); } catch { immutable = true; }
ok(immutable, 'audit_log is append-only');

// Public application (AP-03/04) through submit_application
const [{ id: noticeA }] = await one(`select id from consent_notices where org_id=$1 and locale='en'`, [orgA]);
const [{ id: noticeB }] = await one(`select id from consent_notices where org_id=$1 and locale='en'`, [orgB]);
const submit = (job, email, notice, path) => one(
  `select public.submit_application($1,$2,'Ali Bin Abu','+60 12-345 6789','Asia/Kuala_Lumpur','en','linkedin',
     '{"q1":{"question":"Licence?","answer":"yes"}}'::jsonb,$3,$4,'cv.pdf','application/pdf',1234) as r`,
  [job, email, notice, path]);

let anonBlocked = false;
try { await as('anon', null, () => submit(jobId, 'ali@mail.test', noticeA, `${orgA}/x/1.pdf`)); } catch { anonBlocked = true; }
ok(anonBlocked, 'anon cannot call submit_application');

await one(`update jobs set automations_paused=false where id=$1`, [jobId]);
const [{ r: submitted }] = await as('service_role', null, () => submit(jobId, ' Ali@Mail.TEST ', noticeA, `${orgA}/x/2.pdf`));
const subApp = (await one(`select a.source, a.answers, a.resume_file_id is not null as has_file, c.email, s.kind
  from applications a join candidates c on c.id=a.candidate_id join pipeline_stages s on s.id=a.stage_id
  where a.id=$1`, [submitted.application_id]))[0];
ok(subApp?.email === 'ali@mail.test' && subApp.kind === 'new' && subApp.has_file && subApp.source === 'linkedin',
  'submit_application creates candidate, file and application in New');
ok((await one(`select 1 from consent_records where application_id=$1 and notice_id=$2`, [submitted.application_id, noticeA])).length === 1,
  'consent record stored with the notice shown');
const conf = (await one(`select template_key, status, respect_quiet_hours from messages where id=$1`, [submitted.message_id]))[0];
ok(conf?.template_key === 'application_received' && conf.status === 'queued' && conf.respect_quiet_hours === false,
  'confirmation email queued, exempt from quiet hours');

const errCode = async (fn) => { try { await fn(); return null; } catch (e) { return e.code; } };
ok(await errCode(() => as('service_role', null, () => submit(jobId, 'ali@mail.test', noticeA, `${orgA}/x/3.pdf`))) === '23505',
  'second application to the same job is rejected');
ok((await one(`select 1 from candidate_files where storage_path=$1`, [`${orgA}/x/3.pdf`])).length === 0,
  'rejected application leaves no file row behind');
ok(await errCode(() => as('service_role', null, () => submit(draftId, 'new@mail.test', noticeA, `${orgA}/x/4.pdf`))) === 'P0001',
  'draft job rejects public application');
ok(await errCode(() => as('service_role', null, () => submit(jobId, 'new@mail.test', noticeB, `${orgA}/x/5.pdf`))) === '22023',
  "another organisation's consent notice is rejected");

// Deleting an organisation with applications and consent records cascades cleanly
const D = '44444444-4444-4444-4444-444444444444';
await one(`insert into auth.users(id,email) values ($1,'d@gone.test')`, [D]);
const [{ create_organisation: orgD }] = await as('authenticated', D, () => one(`select public.create_organisation('Gone Co','gone-co')`));
const [{ id: jobD }] = await one(`insert into jobs(org_id,title,status,published_at) values ($1,'Temp','published',now()) returning id`, [orgD]);
const [{ id: noticeD }] = await one(`select id from consent_notices where org_id=$1 and locale='en'`, [orgD]);
await as('service_role', null, () => submit(jobD, 'temp@mail.test', noticeD, `${orgD}/x/1.pdf`));
let orgDeleted = true;
try { await one(`delete from organisations where id=$1`, [orgD]); } catch (e) { orgDeleted = false; console.log('   ', e.message); }
ok(orgDeleted && (await one(`select 1 from candidates where org_id=$1`, [orgD])).length === 0,
  'deleting an organisation removes its applications and consent records');
let stageInUse = false;
try { await one(`delete from pipeline_stages where id=$1`, [stage.new]); } catch { stageInUse = true; }
ok(stageInUse, 'a stage with applications cannot be deleted');

// Notes and notifications: owners may only change the intended columns
const [{ id: noteId }] = await one(`select id from notes limit 1`);
const [{ author_id: noteAuthor }] = await one(`select author_id from notes where id=$1`, [noteId]);
const edited = await as('authenticated', noteAuthor, () => one(`update notes set body='Strong, edited' where id=$1 returning id`, [noteId]));
ok(edited.length === 1, 'author can edit their note text');
let repoint = false;
try { await as('authenticated', noteAuthor, () => one(`update notes set org_id=$1 where id=$2`, [orgB, noteId])); } catch { repoint = true; }
ok(repoint, 'author cannot move a note to another organisation');
const otherEdit = await as('authenticated', A, () => one(`update notes set body='hijack' where id=$1 returning id`, [noteId]));
ok(otherEdit.length === 0, "colleague cannot edit someone else's note");
await one(`insert into notifications(org_id,user_id,kind,payload) values ($1,$2,'mention','{}')`, [orgA, A]);
let notifInsert = false;
try { await as('authenticated', A, () => one(`insert into notifications(org_id,user_id,kind) values ($1,$2,'mention')`, [orgA, HM])); } catch { notifInsert = true; }
ok(notifInsert, 'users cannot create notifications for others');
const marked = await as('authenticated', A, () => one(`update notifications set read_at=now() where user_id=$1 returning id`, [A]));
ok(marked.length === 1, 'user can mark own notification read');
let notifEdit = false;
try { await as('authenticated', A, () => one(`update notifications set payload='{"x":1}' where user_id=$1`, [A])); } catch { notifEdit = true; }
ok(notifEdit, 'user cannot rewrite a notification');
ok((await as('authenticated', HM, () => one(`select id from notifications`))).length === 0, "users cannot read others' notifications");

// Audit log: still immutable directly, but follows user / organisation deletion
let auditEdit = false;
try { await one(`update audit_log set action='tampered'`); } catch { auditEdit = true; }
ok(auditEdit, 'audit_log rows cannot be edited');
let auditNull = false;
try { await one(`update audit_log set actor_id=null`); } catch { auditNull = true; }
ok(auditNull, 'audit_log actor cannot be blanked while the user exists');

const E = '55555555-5555-5555-5555-555555555555';
await one(`insert into auth.users(id,email) values ($1,'e@leaving.test')`, [E]);
const [{ create_organisation: orgE }] = await as('authenticated', E, () => one(`select public.create_organisation('Leaving Co','leaving-co')`));
await one(`insert into audit_log(org_id,actor_id,action,entity) values ($1,$2,'resume.view','candidate_file')`, [orgE, E]);
await one(`insert into audit_log(org_id,actor_id,action,entity) values ($1,$2,'resume.view','candidate_file')`, [orgA, E]);
let soleAdminDelete = false;
try { await one(`delete from auth.users where id=$1`, [E]); } catch (e) { soleAdminDelete = /at least one admin/.test(e.message); }
ok(soleAdminDelete, "an organisation's only admin account cannot be deleted while the organisation exists");
let orgEDeleted = true;
try { await one(`delete from organisations where id=$1`, [orgE]); } catch (e) { orgEDeleted = false; console.log('   ', e.message); }
ok(orgEDeleted && (await one(`select 1 from audit_log where org_id=$1`, [orgE])).length === 0,
  'deleting an organisation with audit entries succeeds');
let userDeleted = true;
try { await one(`delete from auth.users where id=$1`, [E]); } catch (e) { userDeleted = false; console.log('   ', e.message); }
ok(userDeleted && (await one(`select 1 from audit_log where org_id=$1 and actor_id is null and action='resume.view'`, [orgA])).length >= 1,
  'deleting a user keeps their audit entries with actor cleared');

// Team invitations (accept_invitation) and member safeguards
const N = '66666666-6666-6666-6666-666666666666', W = '77777777-7777-7777-7777-777777777777';
await one(`insert into auth.users(id,email,raw_user_meta_data) values ($1,'New.Person@acme.test','{"full_name":"Nina"}'),($2,'wrong@acme.test','{}')`, [N, W]);
const invite = (hash, email, extra = '') => as('authenticated', A, () =>
  one(`insert into invitations(org_id,email,role,token_hash,invited_by${extra ? ',expires_at' : ''}) values ($1,$2,'recruiter',$3,$4${extra ? `,${extra}` : ''}) returning id`, [orgA, email, hash, A]));
await invite('h1', 'new.person@acme.test');
let hmInvite = false;
try { await as('authenticated', HM, () => one(`insert into invitations(org_id,email,role,token_hash,invited_by) values ($1,'x@y.test','admin','hx',$2)`, [orgA, HM])); } catch { hmInvite = true; }
ok(hmInvite, 'only admins can invite');
let dupInvite = false;
try { await invite('h1b', 'new.person@acme.test'); } catch { dupInvite = true; }
ok(dupInvite, 'one open invitation per email');
ok((await as('authenticated', HM, () => one(`select id from invitations`))).length === 0, "non-admins cannot see invitations");

const accept = (uid, hash) => errCode(() => as('authenticated', uid, () => one(`select public.accept_invitation($1)`, [hash])));
ok(await accept(W, 'h1') === 'MC404', 'invitation for another email is refused');
ok(await accept(N, 'nope') === 'MC401', 'unknown token is refused');
ok(await accept(N, 'h1') === null, 'invited person accepts (email matched case-insensitively)');
const nRow = await one(`select role, full_name from members where org_id=$1 and user_id=$2`, [orgA, N]);
ok(nRow[0]?.role === 'recruiter' && nRow[0].full_name === 'Nina', 'they join with the invited role and their name');
ok(await accept(N, 'h1') === 'MC402', 'an invitation works only once');
await invite('h2', 'wrong@acme.test', "now() - interval '1 day'");
ok(await accept(W, 'h2') === 'MC403', 'expired invitation is refused');
await one(`update invitations set expires_at = now() + interval '1 day' where token_hash='h2'`);
await as('authenticated', A, () => one(`update invitations set revoked_at = now() where token_hash='h2'`));
ok(await accept(W, 'h2') === 'MC401', 'revoked invitation is refused');
await invite('h3', 'b@other.test');
ok(await accept(B, 'h3') === 'MC405', 'someone already in another organisation cannot join a second');

let selfDemote = false;
try { await as('authenticated', A, () => one(`update members set role='recruiter' where org_id=$1 and user_id=$2`, [orgA, A])); } catch (e) { selfDemote = /at least one admin/.test(e.message); }
ok(selfDemote, 'the last admin cannot be demoted');
let selfRemove = false;
try { await as('authenticated', A, () => one(`delete from members where org_id=$1 and user_id=$2`, [orgA, A])); } catch (e) { selfRemove = /at least one admin/.test(e.message); }
ok(selfRemove, 'the last admin cannot be removed');
await as('authenticated', A, () => one(`update members set role='admin' where org_id=$1 and user_id=$2`, [orgA, N]));
await as('authenticated', N, () => one(`update members set role='recruiter' where org_id=$1 and user_id=$2`, [orgA, N]));
ok((await one(`select role from members where user_id=$1`, [N]))[0].role === 'recruiter', 'with two admins, one can step down');
let memberInsert = false;
try { await as('authenticated', A, () => one(`insert into members(org_id,user_id,role,email) values ($1,$2,'admin','w@x.test')`, [orgA, W])); } catch { memberInsert = true; }
ok(memberInsert, 'members cannot be added directly, only by invitation');
let emailEdit = false;
try { await as('authenticated', A, () => one(`update members set email='spoof@x.test' where user_id=$1`, [N])); } catch { emailEdit = true; }
ok(emailEdit, "admins cannot change a member's email");
const hmByRecruiter = await as('authenticated', N, () => one(`update members set role='admin' where user_id=$1 returning user_id`, [HM]));
ok(hmByRecruiter.length === 0, 'recruiters cannot change roles');

// AP-05: data requests and erasure
const [{ id: aliId }] = await one(`select id from candidates where org_id=$1 and email='ali@mail.test'`, [orgA]);
const [{ id: aliApp }] = await one(`select id from applications where candidate_id=$1`, [aliId]);
await one(`insert into notes(org_id,application_id,author_id,body) values ($1,$2,$3,'Ali note')`, [orgA, aliApp, A]);
await one(`insert into notifications(org_id,user_id,kind,payload) values ($1,$2,'mention',$3)`, [orgA, A, JSON.stringify({ candidate_id: aliId, candidate_name: 'Ali' })]);
const req = async (kind, cand = aliId) => (await one(
  `insert into data_requests(org_id,candidate_id,email,kind,status,verified_at) values ($1,$2,'ali@mail.test',$3,'open',now()) returning id`,
  [orgA, cand, kind]))[0].id;
const delReq = await req('delete'), exportReq = await req('export');
const erase = (uid, id) => errCode(() => as('authenticated', uid, () => one(`select public.erase_candidate($1) as paths`, [id])));
ok(await erase(HM, delReq) === '42501', 'hiring manager cannot erase a candidate');
ok(await erase(B, delReq) === '42501', 'another organisation cannot erase a candidate');
ok(await erase(A, exportReq) === 'MC422', 'an export request cannot erase data');
let hrInsertReq = false;
try { await as('authenticated', A, () => one(`insert into data_requests(org_id,email,kind) values ($1,'x@y.test','delete')`, [orgA])); } catch { hrInsertReq = true; }
ok(hrInsertReq, 'HR cannot create requests on behalf of candidates');
let hrEditEmail = false;
try { await as('authenticated', A, () => one(`update data_requests set email='other@y.test' where id=$1`, [exportReq])); } catch { hrEditEmail = true; }
ok(hrEditEmail, 'HR cannot change who a request is from');
const [{ paths }] = await as('authenticated', A, () => one(`select public.erase_candidate($1) as paths`, [delReq]));
ok(Array.isArray(paths) && paths.includes(`${orgA}/x/2.pdf`), 'erase returns the resume paths to delete from storage');
ok((await one(`select 1 from candidates where id=$1`, [aliId])).length === 0
  && (await one(`select 1 from applications where id=$1`, [aliApp])).length === 0
  && (await one(`select 1 from notes where application_id=$1`, [aliApp])).length === 0
  && (await one(`select 1 from consent_records where candidate_id=$1`, [aliId])).length === 0
  && (await one(`select 1 from messages where application_id=$1`, [aliApp])).length === 0
  && (await one(`select 1 from notifications where payload->>'candidate_id'=$1`, [aliId])).length === 0,
  'candidate, applications, notes, consent, emails and notifications are all gone');
const [doneReq] = await one(`select status, candidate_id, handled_by, email from data_requests where id=$1`, [delReq]);
ok(doneReq.status === 'completed' && doneReq.candidate_id === null && doneReq.handled_by === A && doneReq.email === 'ali@mail.test',
  'request is closed and kept as the record of handling');
ok((await one(`select 1 from audit_log where action='candidate.erase' and entity_id=$1`, [aliId])).length === 1, 'erasure is audited');
ok(await erase(A, delReq) === 'MC422', 'a completed request cannot be replayed');

// Retention: automatic deletion N months after the last role closed
const R = '88888888-8888-8888-8888-888888888888';
await one(`insert into auth.users(id,email) values ($1,'r@retain.test')`, [R]);
const [{ create_organisation: orgR }] = await as('authenticated', R, () => one(`select public.create_organisation('Retain Co','retain-co')`));
const [{ id: newR }] = await one(`select id from pipeline_stages where org_id=$1 and kind='new'`, [orgR]);
const jobR = async (title) => (await one(`insert into jobs(org_id,title,status,published_at) values ($1,$2,'published',now()) returning id`, [orgR, title]))[0].id;
const candR = async (email, created = 'now()') => (await one(`insert into candidates(org_id,email,full_name,created_at) values ($1,$2,$2,${created}) returning id`, [orgR, email]))[0].id;
const applyR = (job, cand, file) => one(`with f as (insert into candidate_files(org_id,candidate_id,storage_path,original_name,mime_type,size_bytes)
  values ($1,$3,$4,'cv.pdf','application/pdf',10) returning id)
  insert into applications(org_id,job_id,candidate_id,stage_id,resume_file_id) select $1,$2,$3,$5,f.id from f`, [orgR, job, cand, file, newR]);
const jOld = await jobR('Closed long ago'), jOpen = await jobR('Still open'), jRecent = await jobR('Closed recently'), jLapsed = await jobR('Closing date passed');
const cOld = await candR('old@r.test'), cMixed = await candR('mixed@r.test'), cRecent = await candR('recent@r.test'),
      cLapsed = await candR('lapsed@r.test'), cNone = await candR('none@r.test', "now() - interval '13 months'");
await applyR(jOld, cOld, `${orgR}/old.pdf`); await applyR(jOld, cMixed, `${orgR}/mixed1.pdf`); await applyR(jOpen, cMixed, `${orgR}/mixed2.pdf`);
await applyR(jRecent, cRecent, `${orgR}/recent.pdf`); await applyR(jLapsed, cLapsed, `${orgR}/lapsed.pdf`);

await as('authenticated', R, () => one(`update jobs set status='closed' where id=$1`, [jRecent]));
const [{ closed_at: cAt }] = await one(`select closed_at from jobs where id=$1`, [jRecent]);
ok(cAt !== null, 'closing a job records when it closed');
await as('authenticated', R, () => one(`update jobs set status='published' where id=$1`, [jRecent]));
ok((await one(`select closed_at from jobs where id=$1`, [jRecent]))[0].closed_at === null, 'reopening clears it');
await as('authenticated', R, () => one(`update jobs set status='closed' where id=$1`, [jRecent]));
await one(`update jobs set closed_at = now() - interval '2 months' where id=$1`, [jRecent]);
await as('authenticated', R, () => one(`update jobs set status='closed' where id=$1`, [jOld]));
await one(`update jobs set closed_at = now() - interval '13 months' where id=$1`, [jOld]);
await one(`update jobs set closes_at = now() - interval '14 months' where id=$1`, [jLapsed]);

const sched = await as('authenticated', R, () => one(`select candidate_id, delete_after from public.candidate_retention_schedule($1)`, [orgR]));
const due = Object.fromEntries(sched.map((s) => [s.candidate_id, new Date(s.delete_after)]));
ok(!due[cMixed], 'candidate with an application to an open job is kept');
ok(due[cRecent] && Math.round((due[cRecent] - Date.now()) / 86_400_000 / 30) === 10, 'recently closed role: due about 10 months from now');
ok(due[cOld] < new Date() && due[cLapsed] < new Date() && due[cNone] < new Date(), 'old, lapsed and application-less candidates are overdue');
ok(await errCode(() => as('authenticated', HM, () => one(`select * from public.candidate_retention_schedule($1)`, [orgA]))) === '42501',
  'hiring managers cannot see the deletion schedule');
ok(await errCode(() => as('authenticated', R, () => one(`select * from public.purge_expired_candidates(10)`))) === '42501',
  'signed-in users cannot run the purge');

const beforeA = (await one(`select count(*)::int n from candidates where org_id=$1`, [orgA]))[0].n;
const purged = await as('service_role', null, () => one(`select * from public.purge_expired_candidates(100)`));
const purgedR = purged.filter((p) => p.org_id === orgR);
ok(purgedR.length === 3 && [cOld, cLapsed, cNone].every((c) => purgedR.some((p) => p.candidate_id === c)), 'purge deletes exactly the overdue candidates');
ok(purgedR.find((p) => p.candidate_id === cOld).paths.includes(`${orgR}/old.pdf`), 'and returns their resume paths');
ok((await one(`select id from candidates where org_id=$1 order by email`, [orgR])).map((x) => x.id).sort().join() === [cMixed, cRecent].sort().join(),
  'kept: still-open and recent candidates');
ok((await one(`select count(*)::int n from candidates where org_id=$1`, [orgA]))[0].n === beforeA, 'other organisations are untouched (their jobs are open)');
ok((await one(`select 1 from audit_log where org_id=$1 and action='candidate.retention_delete'`, [orgR])).length === 3, 'each deletion is audited');
await one(`update organisations set retention_months = 1 where id=$1`, [orgR]);
ok((await as('service_role', null, () => one(`select * from public.purge_expired_candidates(100)`))).some((p) => p.candidate_id === cRecent),
  'a shorter retention period takes effect on the next run');

// Rate limits (public endpoints)
const hit = (key) => as('service_role', null, () => one(`select public.hit_rate_limit($1, 3, 3600) as ok`, [key]));
const hits = [];
for (let i = 0; i < 4; i++) hits.push((await hit('apply:ip:abc'))[0].ok);
ok(hits.join() === 'true,true,true,false', 'rate limit allows 3 then refuses the 4th');
ok((await hit('apply:ip:other'))[0].ok === true, 'limits are per key');
ok(await errCode(() => as('anon', null, () => one(`select public.hit_rate_limit('x', 1, 60)`))) === '42501', 'visitors cannot touch rate limits');
ok(await errCode(() => as('authenticated', A, () => one(`select * from rate_limits`))) === '42501', 'signed-in users cannot read rate limits');
await one(`update rate_limits set window_start = now() - interval '3 days'`);
ok((await as('service_role', null, () => one(`select public.purge_rate_limits() as n`)))[0].n === 2, 'old windows are purged');

// Bahasa Melayu
const msKeys = (await one(`select key from message_templates where org_id=$1 and locale='ms' order by key`, [orgR])).map((x) => x.key);
ok(msKeys.join() === 'application_received,interview_invite,offer_pending,psychometric_invite,rejected', 'new organisations get Malay versions of every candidate email');
const msBackfill = (await one(`select count(*)::int n from message_templates where org_id=$1 and locale='ms'`, [orgA]))[0].n;
ok(msBackfill === 5, 'existing organisations were given them too');
const lang = (email) => one(`select locale from candidates where org_id=$1 and email=$2`, [orgA, email]);
const [{ id: msNotice }] = await one(`select id from consent_notices where org_id=$1 and locale='ms'`, [orgA]);
await as('service_role', null, () => one(
  `select public.submit_application($1,'siti@mail.test','Siti','','Asia/Kuala_Lumpur','ms','careers_page','{}'::jsonb,$2,$3,'cv.pdf','application/pdf',10)`,
  [jobId, msNotice, `${orgA}/ms/1.pdf`]));
ok((await lang('siti@mail.test'))[0].locale === 'ms', 'applying in Malay stores Malay as the candidate language');
const [{ id: job2 }] = await one(`insert into jobs(org_id,title,status,published_at) values ($1,'Second','published',now()) returning id`, [orgA]);
await as('service_role', null, () => one(
  `select public.submit_application($1,'siti@mail.test','Siti','','Asia/Kuala_Lumpur','en','careers_page','{}'::jsonb,$2,$3,'cv.pdf','application/pdf',10)`,
  [job2, noticeA, `${orgA}/ms/2.pdf`]));
ok((await lang('siti@mail.test'))[0].locale === 'en', "a returning candidate's language follows their latest application");
ok((await one(`insert into data_requests(org_id,email,kind) values ($1,'lang@x.test','export') returning locale`, [orgA]))[0].locale === 'en',
  'data requests default to English');

// Applicant portal sign-in
await one(`insert into applicant_login_tokens(org_id,email,token_hash) values ($1,'siti@mail.test','lt1')`, [orgA]);
const [sess] = await as('service_role', null, () => one(`select * from public.redeem_applicant_login('lt1','sh1')`));
ok(sess?.org_id === orgA && sess.email === 'siti@mail.test', 'a login link becomes a session');
ok(await errCode(() => as('service_role', null, () => one(`select * from public.redeem_applicant_login('lt1','sh2')`))) === 'MC410', 'a login link works once');
await one(`insert into applicant_login_tokens(org_id,email,token_hash,expires_at) values ($1,'siti@mail.test','lt2',now() - interval '1 minute')`, [orgA]);
ok(await errCode(() => as('service_role', null, () => one(`select * from public.redeem_applicant_login('lt2','sh3')`))) === 'MC410', 'an expired login link is refused');
ok(await errCode(() => as('anon', null, () => one(`select * from public.redeem_applicant_login('x','y')`))) === '42501', 'visitors cannot redeem directly');
ok(await errCode(() => as('authenticated', A, () => one(`select * from applicant_sessions`))) === '42501', 'HR cannot read applicant sessions');
await one(`delete from candidates where org_id=$1 and email='siti@mail.test'`, [orgA]);
ok((await one(`select 1 from applicant_sessions where email='siti@mail.test'`)).length === 0, 'deleting a candidate ends their sessions');

// Talent pool
const poolNotices = await one(`select locale from consent_notices where org_id=$1 and purpose='talent_pool' order by locale`, [orgR]);
ok(poolNotices.map((x) => x.locale).join() === 'en,ms', 'organisations get talent-pool notices in English and Malay');
const [{ id: poolNoticeA }] = await one(`select id from consent_notices where org_id=$1 and purpose='talent_pool' and locale='en'`, [orgA]);
const [{ id: poolNoticeB }] = await one(`select id from consent_notices where org_id=$1 and purpose='talent_pool' and locale='en'`, [orgB]);
const submitPool = (email, pool, path) => as('service_role', null, () => one(
  `select public.submit_application($1,$2,'Pool Person','','Asia/Kuala_Lumpur','en','careers_page','{}'::jsonb,$3,$4,'cv.pdf','application/pdf',10,$5) as r`,
  [job2, email, noticeA, path, pool]));
await submitPool('pool@mail.test', poolNoticeA, `${orgA}/pool/1.pdf`);
const poolRec = await one(`select r.purpose from consent_records r join candidates c on c.id=r.candidate_id where c.email='pool@mail.test' order by r.purpose`);
ok(poolRec.map((x) => x.purpose).join() === 'application,talent_pool', 'opting in at apply time records a separate talent-pool consent');
await submitPool('nopool@mail.test', null, `${orgA}/pool/2.pdf`);
ok((await one(`select 1 from consent_records r join candidates c on c.id=r.candidate_id where c.email='nopool@mail.test' and r.purpose='talent_pool'`)).length === 0,
  'not ticking the box records no talent-pool consent');
ok(await errCode(() => submitPool('x-pool@mail.test', poolNoticeB, `${orgA}/pool/3.pdf`)) === '22023', "another organisation's talent-pool notice is refused");

const [{ id: jPool }] = await one(`insert into jobs(org_id,title,status,published_at) values ($1,'Pool role','published',now()) returning id`, [orgR]);
const [{ id: cPool }] = await one(`insert into candidates(org_id,email,full_name) values ($1,'inpool@r.test','In Pool') returning id`, [orgR]);
const [{ id: cPlain }] = await one(`insert into candidates(org_id,email,full_name) values ($1,'plain@r.test','Plain') returning id`, [orgR]);
for (const c of [cPool, cPlain]) await one(`insert into applications(org_id,job_id,candidate_id,stage_id) values ($1,$2,$3,$4)`, [orgR, jPool, c, newR]);
await one(`update organisations set retention_months=12, talent_pool_months=24 where id=$1`, [orgR]);
await one(`update jobs set status='closed' where id=$1`, [jPool]);
await one(`update jobs set closed_at = now() - interval '13 months' where id=$1`, [jPool]);
const [{ id: poolNoticeR }] = await one(`select id from consent_notices where org_id=$1 and purpose='talent_pool' and locale='en'`, [orgR]);
await one(`insert into consent_records(org_id,candidate_id,notice_id,purpose,given_at) values ($1,$2,$3,'talent_pool',now() - interval '13 months')`, [orgR, cPool, poolNoticeR]);
const sched2 = Object.fromEntries((await as('authenticated', R, () => one(`select candidate_id, delete_after from public.candidate_retention_schedule($1)`, [orgR])))
  .map((x) => [x.candidate_id, new Date(x.delete_after)]));
ok(sched2[cPlain] < new Date(), 'without the pool: due 12 months after the role closed');
ok(sched2[cPool] > new Date() && Math.round((sched2[cPool] - Date.now()) / 86_400_000 / 30) === 11, 'in the pool: kept 24 months (about 11 months left)');
await one(`update consent_records set withdrawn_at = now() where candidate_id=$1 and purpose='talent_pool'`, [cPool]);
const sched3 = Object.fromEntries((await as('authenticated', R, () => one(`select candidate_id, delete_after from public.candidate_retention_schedule($1)`, [orgR])))
  .map((x) => [x.candidate_id, new Date(x.delete_after)]));
ok(sched3[cPool] < new Date(), 'leaving the pool returns them to the standard period');

// Push subscriptions (PWA)
await as('authenticated', A, () => one(`insert into push_subscriptions(user_id,endpoint,p256dh,auth) values ($1,'https://push.example/a','k','s')`, [A]));
let foreignSub = false;
try { await as('authenticated', A, () => one(`insert into push_subscriptions(user_id,endpoint,p256dh,auth) values ($1,'https://push.example/b','k','s')`, [HM])); } catch { foreignSub = true; }
ok(foreignSub, 'users cannot register push for someone else');
ok((await as('authenticated', HM, () => one(`select id from push_subscriptions`))).length === 0, "users cannot see others' push subscriptions");
let httpSub = false;
try { await one(`insert into push_subscriptions(user_id,endpoint,p256dh,auth) values ($1,'http://insecure.example','k','s')`, [A]); } catch { httpSub = true; }
ok(httpSub, 'push endpoints must be https');

// Resume keywords and resume text
await as('authenticated', A, () => one(`update jobs set keywords='[{"term":"SQL","weight":2,"required":true}]'::jsonb where id=$1`, [jobId]));
ok((await one(`select keywords->0->>'term' t from jobs where id=$1`, [jobId]))[0].t === 'SQL', 'HR can set job keywords');
ok(await errCode(() => as('anon', null, () => one(`select keywords from jobs`))) === '42501', 'visitors cannot read job keywords');
ok((await as('authenticated', HM, () => one(`update jobs set keywords='[]'::jsonb where id=$1 returning id`, [jobId]))).length === 0, 'hiring managers cannot change keywords');
ok(await errCode(() => one(`update jobs set keywords='{}'::jsonb where id=$1`, [jobId])) === '23514', 'keywords must be a list');
await as('authenticated', A, () => one(`update jobs set requirements='{"experience":{"years":3,"required":true}}'::jsonb where id=$1`, [jobId]));
ok((await one(`select requirements->'experience'->>'years' y from jobs where id=$1`, [jobId]))[0].y === '3', 'HR can set job requirements');
ok(await errCode(() => as('anon', null, () => one(`select requirements from jobs`))) === '42501', 'visitors cannot read job requirements');
ok((await as('authenticated', HM, () => one(`update jobs set requirements='{}'::jsonb where id=$1 returning id`, [jobId]))).length === 0, 'hiring managers cannot change requirements');
ok(await errCode(() => one(`update jobs set requirements='[]'::jsonb where id=$1`, [jobId])) === '23514', 'requirements must be an object');
const [{ id: jHidden }] = await one(`insert into jobs(org_id,title,status,published_at) values ($1,'Unassigned role','published',now()) returning id`, [orgA]);
const textFor = async (job, email) => {
  const [{ id: c }] = await one(`insert into candidates(org_id,email,full_name) values ($1,$2,'Text Person') returning id`, [orgA, email]);
  const [{ id: f }] = await one(`insert into candidate_files(org_id,candidate_id,storage_path,original_name,mime_type,size_bytes) values ($1,$2,$3,'cv.pdf','application/pdf',10) returning id`, [orgA, c, `${orgA}/text/${email}.pdf`]);
  await one(`insert into applications(org_id,job_id,candidate_id,stage_id,resume_file_id) values ($1,$2,$3,$4,$5)`, [orgA, job, c, stage.new, f]);
  await as('service_role', null, () => one(`insert into resume_texts(file_id,org_id,status,body) values ($1,$2,'done','I know SQL')`, [f, orgA]));
  return { c, f };
};
const tShown = await textFor(jobId, 'text1@mail.test');
const tHidden = await textFor(jHidden, 'text2@mail.test');
ok((await as('authenticated', A, () => one(`select file_id from resume_texts where file_id in ($1,$2)`, [tShown.f, tHidden.f]))).length === 2, 'HR reads resume text');
const hmTexts = (await as('authenticated', HM, () => one(`select file_id from resume_texts where file_id in ($1,$2)`, [tShown.f, tHidden.f]))).map((x) => x.file_id);
ok(hmTexts.length === 1 && hmTexts[0] === tShown.f, 'hiring managers read resume text only for assigned jobs');
ok((await as('authenticated', B, () => one(`select file_id from resume_texts`))).length === 0, 'other tenants cannot read resume text');
ok(await errCode(() => as('authenticated', A, () => one(`insert into resume_texts(file_id,org_id,status) values ($1,$2,'done')`, [tHidden.f, orgA]))) === '42501', 'signed-in users cannot write resume text');
ok(await errCode(() => as('anon', null, () => one(`select body from resume_texts`))) === '42501', 'visitors cannot read resume text');
await one(`delete from candidates where id=$1`, [tShown.c]);
ok((await one(`select 1 from resume_texts where file_id=$1`, [tShown.f])).length === 0, 'deleting a candidate deletes their resume text');


// ---- interviews ----
const T0 = `now() + interval '1 day'`, T1 = `now() + interval '1 day 1 hour'`;
const mkInterview = (org, app, extra = '') => one(`insert into interviews(org_id,application_id,scheduled_at,ends_at${extra ? ',' + extra.split('|')[0] : ''}) values ($1,$2,${T0},${T1}${extra ? ',' + extra.split('|')[1] : ''}) returning id`, [org, app]);
const [{ id: ivId }] = await as('authenticated', A, () => mkInterview(orgA, appId));
ok(!!ivId, 'HR can schedule an interview');
ok((await as('authenticated', A, () => one(`select id from interviews`))).length === 1, 'HR reads interviews');
ok((await as('authenticated', B, () => one(`select id from interviews`))).length === 0, 'other tenants cannot read interviews');
ok((await as('authenticated', HM, () => one(`select id from interviews`))).length === 1, 'assigned hiring managers read interviews');
ok(await errCode(() => as('authenticated', HM, () => mkInterview(orgA, appId))) === '42501', 'hiring managers cannot schedule interviews');
ok((await as('authenticated', HM, () => one(`update interviews set status='cancelled' where id=$1 returning id`, [ivId]))).length === 0, 'hiring managers cannot change interviews');
ok((await as('authenticated', HM, () => one(`delete from interviews where id=$1 returning id`, [ivId]))).length === 0, 'hiring managers cannot delete interviews');
ok(await errCode(() => as('authenticated', B, () => mkInterview(orgB, appId))) === '23503', 'an interview cannot point at another tenant\'s application');
ok(await errCode(() => mkInterview(orgA, appId, `status|'maybe'`)) === '22P02', 'status must be a known value');
ok(await errCode(() => one(`insert into interviews(org_id,application_id,scheduled_at,ends_at) values ($1,$2,${T1},${T0})`, [orgA, appId])) === '23514', 'an interview must end after it starts');
ok(await errCode(() => as('anon', null, () => one(`select id from interviews`))) === '42501', 'visitors cannot read interviews');
const [{ id: iv2 }] = await mkInterview(orgA, appId, `interviewer_id|'${HM}'`);
await one(`delete from members where org_id=$1 and user_id=$2`, [orgA, HM]);
ok((await one(`select interviewer_id from interviews where id=$1`, [iv2]))[0].interviewer_id === null, 'removing a member clears them as interviewer');
await as('authenticated', A, () => one(`delete from interviews where id=$1`, [ivId])).catch(() => {});
await one(`delete from applications where id=$1`, [appId]);
ok((await one(`select 1 from interviews`)).length === 0, 'deleting an application deletes its interviews');

// ---- email sender schedule ----
// PGlite has no pg_cron, pg_net or Vault: the migration must still apply, skip
// scheduling, and leave a sender that does nothing instead of failing.
ok((await one(`select 1 from pg_proc where proname = 'run_email_sender' and pronamespace = 'private'::regnamespace`)).length === 1,
  'email sender function exists');
ok((await one(`select 1 from pg_extension where extname in ('pg_cron','pg_net')`)).length === 0,
  'without pg_cron/pg_net the migration skips scheduling');
ok(await one(`select private.run_email_sender()`).then(() => true, () => false),
  'without Vault the sender does nothing instead of failing');
ok(await errCode(() => as('authenticated', A, () => one(`select private.run_email_sender()`))) === '42501',
  'signed-in users cannot run the email sender');
ok(await errCode(() => as('anon', null, () => one(`select private.run_email_sender()`))) === '42501',
  'visitors cannot run the email sender');

// ---- psychometric questionnaires ----
const pStages = Object.fromEntries((await one(`select kind, id from pipeline_stages where org_id=$1`, [orgA])).map(s => [s.kind, s.id]));
ok(!!pStages.assessment, 'organisations have an Assessment stage');
ok((await one(`select position from pipeline_stages where id=$1`, [pStages.assessment]))[0].position === 30, 'Assessment sits between Under review and Interview');
ok((await one(`select locale from message_templates where org_id=$1 and key='psychometric_invite' order by locale`, [orgA])).map(r => r.locale).join() === 'en,ms',
  'questionnaire invitation template exists in English and Malay');

const QS = JSON.stringify([
  { id: 'q1', text_en: 'I stay calm with upset patients', text_ms: null, trait: 'Composure', reverse: false },
  { id: 'q2', text_en: 'I find routine work frustrating', text_ms: null, trait: 'Composure', reverse: true },
]);
const [{ id: testId }] = await as('authenticated', A, () =>
  one(`insert into psychometric_tests(org_id,name,questions,due_days) values ($1,'Work style',$2,5) returning id`, [orgA, QS]));
ok(!!testId, 'HR can create a questionnaire');
ok((await as('authenticated', B, () => one(`select id from psychometric_tests`))).length === 0, 'other tenants cannot read questionnaires');
ok(await errCode(() => as('authenticated', B, () => one(`insert into psychometric_tests(org_id,name) values ($1,'x')`, [orgA]))) === '42501',
  'other tenants cannot create questionnaires in org A');
ok(await errCode(() => as('anon', null, () => one(`select id from psychometric_tests`))) === '42501', 'visitors cannot read questionnaires');
ok(await errCode(() => one(`insert into psychometric_tests(org_id,name,questions) values ($1,'x','{"a":1}')`, [orgA])) === '23514',
  'questions must be a list');
ok(await errCode(() => one(`insert into psychometric_tests(org_id,name,due_days) values ($1,'x',0)`, [orgA])) === '23514',
  'due days must be 1 to 30');
const [{ id: otherTest }] = await one(`insert into psychometric_tests(org_id,name,questions) values ($1,'Other co test',$2) returning id`, [orgB, QS]);
ok(await errCode(() => one(`update jobs set psychometric_test_id=$1 where id=$2`, [otherTest, jobId])) === '23503',
  'a job cannot use another tenant\'s questionnaire');
await as('authenticated', A, () => one(`update jobs set psychometric_test_id=$1 where id=$2`, [testId, jobId]));
ok((await one(`select psychometric_test_id from jobs where id=$1`, [jobId]))[0].psychometric_test_id === testId, 'HR can pick a questionnaire for a job');
ok((await as('anon', null, () => one(`select id from jobs`))).length >= 1 &&
  await errCode(() => as('anon', null, () => one(`select psychometric_test_id from jobs`))) === '42501',
  'visitors cannot see which questionnaire a job uses');

const [{ id: pCand }] = await one(`insert into candidates(org_id,email,full_name) values ($1,'psy@mail.test','Psy') returning id`, [orgA]);
const [{ id: pApp }] = await one(`insert into applications(org_id,job_id,candidate_id,stage_id) values ($1,$2,$3,$4) returning id`,
  [orgA, jobId, pCand, pStages.new]);
const moveTo = (kind, uid = A) => as('authenticated', uid, () => one(`update applications set stage_id=$1 where id=$2 returning id`, [pStages[kind], pApp]));

ok(await errCode(() => moveTo('interview')) === 'MC412', 'gate: cannot move to Interview before the questionnaire');
ok(await errCode(() => moveTo('offer')) === 'MC412', 'gate: cannot skip ahead to Offer either');
await moveTo('assessment');
let pa = await one(`select id, status, test_name, due_at > now() + interval '4 days' and due_at < now() + interval '6 days' as due_ok,
  jsonb_array_length(snapshot->'questions') n, sent_by from psychometric_assignments where application_id=$1`, [pApp]);
ok(pa.length === 1 && pa[0].status === 'sent' && pa[0].due_ok && pa[0].n === 2 && pa[0].sent_by === A,
  'moving to Assessment sends the job\'s questionnaire with a due date and a snapshot of the questions');
ok((await one(`select status from messages where application_id=$1 and template_key='psychometric_invite'`, [pApp])).map(r => r.status).join() === 'queued',
  'moving to Assessment queues the invitation email');
await one(`update psychometric_tests set questions='[]' where id=$1`, [testId]);
ok((await one(`select jsonb_array_length(snapshot->'questions') n from psychometric_assignments where id=$1`, [pa[0].id]))[0].n === 2,
  'editing the questionnaire later does not change one already sent');
await one(`update psychometric_tests set questions=$2 where id=$1`, [testId, QS]);
ok(await errCode(() => moveTo('interview')) === 'MC412', 'gate: an open questionnaire still blocks Interview');

ok((await as('authenticated', A, () => one(`select id from psychometric_assignments`))).length === 1, 'HR reads questionnaire results');
ok((await as('authenticated', B, () => one(`select id from psychometric_assignments`))).length === 0, 'other tenants cannot read questionnaire results');
ok(await errCode(() => as('anon', null, () => one(`select id from psychometric_assignments`))) === '42501', 'visitors cannot read questionnaire results');
ok(await errCode(() => as('authenticated', A, () => one(`update psychometric_assignments set status='submitted', submitted_at=now() where id=$1`, [pa[0].id]))) === '42501',
  'HR cannot write answers or mark a questionnaire submitted directly');
await one(`insert into members(org_id,user_id,role,email) values ($1,$2,'hiring_manager','hm@acme.test')`, [orgA, HM]);
await one(`insert into job_assignments(org_id,job_id,user_id) values ($1,$2,$3)`, [orgA, jobId, HM]);
ok((await as('authenticated', HM, () => one(`select id from psychometric_assignments`))).length === 1, 'assigned hiring managers read questionnaire results');
ok(await errCode(() => as('authenticated', HM, () => one(`select public.waive_psychometric($1,'not my call')`, [pApp]))) === '42501',
  'hiring managers cannot skip a questionnaire');
ok(await errCode(() => as('authenticated', B, () => one(`select public.extend_psychometric($1,3)`, [pa[0].id]))) === '42501',
  'other tenants cannot extend a questionnaire');

await as('authenticated', A, () => one(`select public.extend_psychometric($1,10,true)`, [pa[0].id]));
ok((await one(`select due_at > now() + interval '9 days' v from psychometric_assignments where id=$1`, [pa[0].id]))[0].v, 'HR can extend the due date');
ok((await one(`select count(*)::int n from messages where application_id=$1 and template_key='psychometric_invite'`, [pApp]))[0].n === 2,
  'extending with a reminder emails the candidate again');
ok(await errCode(() => as('authenticated', A, () => one(`select public.extend_psychometric($1,40)`, [pa[0].id]))) === '22023', 'extensions are 1 to 30 days');
ok(await errCode(() => as('authenticated', A, () => one(`select public.send_psychometric($1)`, [pApp]))) === 'MC409',
  'cannot send a second questionnaire while one is open');

// Candidate answers and submits (the server does this with the service role).
await one(`update psychometric_assignments set answers='{"q1":4,"q2":2}', status='submitted', submitted_at=now() where id=$1`, [pa[0].id]);
await moveTo('interview');
ok((await one(`select k.kind from applications a join pipeline_stages k on k.id=a.stage_id where a.id=$1`, [pApp]))[0].kind === 'interview',
  'gate: a submitted questionnaire lets the candidate move to Interview');
await moveTo('assessment');
ok((await one(`select status from psychometric_assignments where application_id=$1`, [pApp]))[0].status === 'submitted',
  'moving back to Assessment keeps the submitted answers (no resend)');
await moveTo('offer');
ok(await errCode(() => as('authenticated', A, () => one(`select public.waive_psychometric($1,'skip it')`, [pApp]))) === 'MC409',
  'a submitted questionnaire cannot be skipped');

// Skipping with a reason
const [{ id: wCand }] = await one(`insert into candidates(org_id,email,full_name) values ($1,'skip@mail.test','Skip') returning id`, [orgA]);
const [{ id: wApp }] = await one(`insert into applications(org_id,job_id,candidate_id,stage_id) values ($1,$2,$3,$4) returning id`,
  [orgA, jobId, wCand, pStages.assessment]);
ok(await errCode(() => as('authenticated', A, () => one(`select public.waive_psychometric($1,'  ')`, [wApp]))) === '22023', 'skipping needs a reason');
await as('authenticated', A, () => one(`select public.waive_psychometric($1,'Internal transfer, assessed last year')`, [wApp]));
ok((await one(`select status, waive_reason, waived_by from psychometric_assignments where application_id=$1`, [wApp]))
  .every(r => r.status === 'waived' && r.waive_reason === 'Internal transfer, assessed last year' && r.waived_by === A), 'HR can skip a questionnaire with a reason');
ok((await one(`select metadata->>'reason' r from audit_log where action='psychometric.waive' and entity_id=$1`, [wApp]))[0]?.r === 'Internal transfer, assessed last year',
  'skipping is recorded in the audit log');
await as('authenticated', A, () => one(`update applications set stage_id=$1 where id=$2`, [pStages.interview, wApp]));
ok((await one(`select stage_id from applications where id=$1`, [wApp]))[0].stage_id === pStages.interview, 'gate: a skipped questionnaire lets the candidate move on');

// Rejection closes an open questionnaire and cancels its waiting invitation
const [{ id: rCand }] = await one(`insert into candidates(org_id,email,full_name) values ($1,'rej@mail.test','Rej') returning id`, [orgA]);
const [{ id: rApp }] = await one(`insert into applications(org_id,job_id,candidate_id,stage_id) values ($1,$2,$3,$4) returning id`,
  [orgA, jobId, rCand, pStages.new]);
await as('authenticated', A, () => one(`update applications set stage_id=$1 where id=$2`, [pStages.assessment, rApp]));
await as('authenticated', A, () => one(`update applications set stage_id=$1 where id=$2`, [pStages.rejected, rApp]));
ok((await one(`select status from psychometric_assignments where application_id=$1`, [rApp]))[0].status === 'cancelled', 'rejection closes an open questionnaire');
ok((await one(`select status from messages where application_id=$1 and template_key='psychometric_invite'`, [rApp]))[0].status === 'cancelled',
  'rejection cancels an invitation still waiting to go out');
await as('authenticated', A, () => one(`update applications set stage_id=$1 where id=$2`, [pStages.assessment, rApp]));
ok((await one(`select status from psychometric_assignments where application_id=$1`, [rApp]))[0].status === 'sent', 'moving back to Assessment reopens it');

// Paused emails: questionnaire still opens, no email
await one(`update jobs set automations_paused=true where id=$1`, [jobId]);
const [{ id: qCand }] = await one(`insert into candidates(org_id,email,full_name) values ($1,'quiet@mail.test','Quiet') returning id`, [orgA]);
const [{ id: qApp }] = await one(`insert into applications(org_id,job_id,candidate_id,stage_id) values ($1,$2,$3,$4) returning id`,
  [orgA, jobId, qCand, pStages.new]);
await as('authenticated', A, () => one(`update applications set stage_id=$1 where id=$2`, [pStages.assessment, qApp]));
ok((await one(`select 1 from psychometric_assignments where application_id=$1`, [qApp])).length === 1 &&
  (await one(`select 1 from messages where application_id=$1 and template_key='psychometric_invite'`, [qApp])).length === 0,
  'paused emails: the questionnaire opens without an email');
await one(`update jobs set automations_paused=false where id=$1`, [jobId]);

// No questionnaire on the job: no gate
await one(`update jobs set psychometric_test_id=null where id=$1`, [jobId]);
const [{ id: nCand }] = await one(`insert into candidates(org_id,email,full_name) values ($1,'none@mail.test','None') returning id`, [orgA]);
const [{ id: nApp }] = await one(`insert into applications(org_id,job_id,candidate_id,stage_id) values ($1,$2,$3,$4) returning id`,
  [orgA, jobId, nCand, pStages.new]);
await as('authenticated', A, () => one(`update applications set stage_id=$1 where id=$2`, [pStages.interview, nApp]));
ok((await one(`select stage_id from applications where id=$1`, [nApp]))[0].stage_id === pStages.interview, 'jobs without a questionnaire have no gate');

await one(`delete from psychometric_tests where id=$1`, [testId]);
ok((await one(`select test_id, test_name from psychometric_assignments where application_id=$1`, [pApp]))[0].test_name === 'Work style',
  'deleting a questionnaire keeps answers already given');
await one(`delete from applications where id=$1`, [pApp]);
ok((await one(`select 1 from psychometric_assignments where application_id=$1`, [pApp])).length === 0, 'deleting an application deletes its answers');

console.log(failures ? `\n${failures} FAILED` : '\nALL PASSED');
process.exit(failures ? 1 : 0);
