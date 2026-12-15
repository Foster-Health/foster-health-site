const assert = require("node:assert/strict");
const test = require("node:test");

const { normalizeHtml, pdfFingerprint, lineDiff, compareSource, dateEvents, STALE_DAYS } = require("../scripts/states/watch");

test("page text drops scripts, menus and tags, and keeps the readable lines", () => {
  const text = normalizeHtml(
    "<html><head><script>var x = 1;</script><style>p{}</style></head><body><nav>Home Menu</nav>" +
      "<h1>Nursing Facility Rates</h1><p>The picture date is&nbsp;March&#160;31.</p><footer>© 2026 State</footer></body></html>"
  );
  assert.equal(text, "Nursing Facility Rates\nThe picture date is March 31.");
});

test("the diff ignores noise lines and reports real edits", () => {
  const before = "Rates change July 1.\nLast updated 12/01/2026\nPicture date March 31.";
  const after = "Rates change July 1.\nLast updated 12/08/2026\nPicture date April 1.";
  const diff = lineDiff(before, after);
  assert.deepEqual(diff.added, ["Picture date April 1."]);
  assert.deepEqual(diff.removed, ["Picture date March 31."]);
});

test("a source is reported only when it changes, stops working, or works again", () => {
  const ok = (hash) => ({ status: "ok", hash });
  assert.equal(compareSource(undefined, ok("a")), null, "the first copy is saved without a report");
  assert.deepEqual(compareSource(undefined, { status: "broken", detail: "HTTP 404" }), { type: "broken", detail: "HTTP 404" });
  assert.equal(compareSource(ok("a"), ok("a")), null);
  assert.deepEqual(compareSource(ok("a"), ok("b")), { type: "changed" });
  assert.deepEqual(compareSource(ok("a"), { status: "blocked", detail: "HTTP 403" }), { type: "blocked", detail: "HTTP 403" });
  assert.equal(compareSource({ status: "blocked", hash: "a" }, { status: "blocked" }), null, "reported once only");
  assert.deepEqual(compareSource({ status: "broken", hash: "a" }, ok("a")), { type: "recovered" });
  assert.equal(compareSource({ status: "blocked" }, ok("a")), null, "a source never read before has no copy to compare");
});

test("key dates after the last check and old checks become events", () => {
  const rule = {
    checked_on: "2026-12-15",
    key_dates: [
      { date: "2026-07-01", event: "Already checked" },
      { date: "2027-01-01", event: "PA reaches 100% PDPM" },
      { date: "2027-07-01", event: "Not yet" },
      { date: "2027", event: "Not a full date" },
    ],
  };
  assert.deepEqual(dateEvents(rule, "2026-12-20"), []);
  assert.deepEqual(dateEvents(rule, "2027-01-02"), [{ type: "key_date", date: "2027-01-01", text: "PA reaches 100% PDPM" }]);
  assert.deepEqual(
    dateEvents({ checked_on: "2026-12-15" }, "2027-03-05").map((event) => event.type),
    ["due"],
    "a warning before the pages hide the rules"
  );
  assert.deepEqual(dateEvents({ checked_on: "2026-12-15" }, "2027-03-20"), [{ type: "stale", age: STALE_DAYS + 5 }]);
  assert.deepEqual(dateEvents({}, "2027-01-01"), [{ type: "stale", age: null }]);
});

test("a PDF rebuilt on download keeps the same fingerprint", () => {
  const build = (stamp, id) =>
    Buffer.from(`%PDF-1.7\n<</M (D:${stamp}) /CreationDate (D:${stamp}+00'00')>>\nRates\ntrailer <</ID [<${id}><${id}>]>>`, "latin1");
  assert.equal(pdfFingerprint(build("20261215145937", "AB12")), pdfFingerprint(build("20261222090000", "CD34")));
  assert.notEqual(pdfFingerprint(build("20261215145937", "AB12")), pdfFingerprint(Buffer.from("%PDF-1.7\nNew rates", "latin1")));
});
