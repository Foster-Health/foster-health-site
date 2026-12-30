const assert = require("node:assert/strict");
const test = require("node:test");

const contactHandler = require("../api/contact-submit");
const roiHandler = require("../api/roi-submit");

async function post(handler, body) {
  const response = {
    code: null,
    body: null,
    status(code) {
      this.code = code;
      return this;
    },
    json(value) {
      this.body = value;
      return this;
    },
  };
  await handler({ method: "POST", body }, response);
  return response;
}

test("both endpoints reject free text, extra fields and invalid mailboxes before sending", async () => {
  for (const handler of [contactHandler, roiHandler]) {
    for (const body of [null, [], "{", {}, { email: "a@example.com\r\n" }, { email: "Name <a@example.com>" },
      { email: "a@example.com,b@example.com" }, { email: "a@example.com\r\nBcc: b@example.com" },
      { email: "a".repeat(250) + "@example.com" },
      ...["message", "facilityName", "name", "org", "phone", "census", "attachments", "subject"]
        .map(field => ({ email: "a@example.com", [field]: "private" }))]) {
      assert.equal((await post(handler, body)).code, 400);
    }
  }
});

test("only the validated callback address varies in each provider request", async () => {
  const originalFetch = global.fetch;
  const originalKey = process.env.RESEND_API;
  process.env.RESEND_API = "test-only";
  try {
    for (const [handler, subject] of [[contactHandler, "Foster website contact request"],
      [roiHandler, "Foster ROI follow-up request"]]) {
      let sent;
      global.fetch = async (_url, options) => {
        sent = JSON.parse(options.body);
        return { ok: true };
      };
      assert.equal((await post(handler, { email: "Avery@Example.com" })).code, 200);
      assert.deepEqual(sent, {
        from: "followup@notify.fosterhealth.io", to: ["pranav@fosterhealth.io"],
        reply_to: "avery@example.com", subject,
        text: "A website visitor requested a follow-up. Reply to this email to contact them.",
      });
      global.fetch = async () => ({ ok: false });
      assert.equal((await post(handler, { email: "a@example.com" })).code, 502);
    }
  } finally {
    global.fetch = originalFetch;
    if (originalKey === undefined) delete process.env.RESEND_API;
    else process.env.RESEND_API = originalKey;
  }
});
