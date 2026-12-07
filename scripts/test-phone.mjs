// Unit tests for phone number validation on the application form. Run: npm run test:phone
import { applicantInput, normalizePhone } from "../src/lib/applications/validate.ts";

let failures = 0;
const ok = (cond, msg) => { console.log(`${cond ? "PASS" : "FAIL"}  ${msg}`); if (!cond) failures++; };
const is = (input, want) => { const got = normalizePhone(input); ok(got === want, `${JSON.stringify(input)} → ${JSON.stringify(got)}${got === want ? "" : ` (want ${JSON.stringify(want)})`}`); };

// Malaysian mobiles, every common way of writing them
is("+60 11-5734 9423", "+60 11-5734 9423");
is("011-5734 9423", "+60 11-5734 9423");
is("01157349423", "+60 11-5734 9423");
is("+601157349423", "+60 11-5734 9423");
is("601157349423", "+60 11-5734 9423");
is("+60 011-5734 9423", "+60 11-5734 9423");
is("012-345 6789", "+60 12-345 6789");
is("012 345 6789", "+60 12-345 6789");
is("012.345.6789", "+60 12-345 6789");
is("(012) 345-6789", "+60 12-345 6789");
is("0193456789", "+60 19-345 6789");
is("+6012-3456789", "+60 12-345 6789");
// Landlines
is("03-1234 5678", "+60 3-1234 5678");
is("+60 3 1234 5678", "+60 3-1234 5678");
is("082-123 456", "+60 82-12 3456");
// Other countries
is("+65 9123 4567", "+6591234567");
is("+44 20 7946 0958", "+442079460958");
// Not phone numbers
is("12345", null);
is("012-345", null);
is("0123456789012", null);
is("abc", null);
is("+60 12-345 6789 ext 5", null);
is("0012345678", null);
is("+0 1234567", null);
is("6012", null);

// Through the form schema (as the application form uses it)
const e = new Proxy({}, { get: (_, k) => String(k) });
const base = { full_name: "Siti", email: "siti@example.test", consent: "on", notice_id: "6b1a5b1e-4a0e-4c1a-9f3e-0c8f5d2a1b3c" };
const parse = (phone) => applicantInput(e).safeParse({ ...base, phone });
ok(parse("011-5734 9423").success && parse("011-5734 9423").data.phone === "+60 11-5734 9423", "form accepts 011-… and stores +60 format");
ok(parse("").success && parse("").data.phone === "", "phone stays optional");
ok(parse(undefined).success && parse(undefined).data.phone === "", "missing phone is fine");
const bad = parse("123");
ok(!bad.success && bad.error.issues.some((i) => i.path[0] === "phone" && i.message === "phoneInvalid"), "invalid phone shows the phone error");

console.log(failures ? `\n${failures} FAILED` : "\nALL PASSED");
process.exit(failures ? 1 : 0);
