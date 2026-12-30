const { z } = require("zod");

const request = z.object({
  email: z.string().max(254).regex(/^[^\r\n]+$/).trim().toLowerCase().pipe(z.email()),
}).strict();

const subjects = Object.freeze({
  contact: "Foster website contact request",
  roi: "Foster ROI follow-up request",
});

module.exports = function callback(kind) {
  if (!Object.hasOwn(subjects, kind)) throw new Error("Invalid callback type");

  return async function handler(req, res) {
    if (req.method !== "POST") {
      res.setHeader("Allow", "POST");
      return res.status(405).json({ error: "Method not allowed." });
    }
    let payload = req.body;
    if (typeof payload === "string") {
      try {
        payload = JSON.parse(payload);
      } catch {
        return res.status(400).json({ error: "Invalid JSON payload." });
      }
    }
    const result = request.safeParse(payload);
    if (!result.success) {
      return res.status(400).json({ error: "Enter only a valid work email. Refresh the page if the form has changed." });
    }
    const apiKey = process.env.RESEND_API || process.env.RESEND_API_KEY;
    if (!apiKey) return res.status(500).json({ error: "Email is unavailable." });

    try {
      const response = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          from: "followup@notify.fosterhealth.io",
          to: ["pranav@fosterhealth.io"],
          reply_to: result.data.email,
          subject: subjects[kind],
          text: "A website visitor requested a follow-up. Reply to this email to contact them.",
        }),
      });
      if (response.ok) return res.status(200).json({ ok: true });
    } catch {
      // Never include provider responses or submitted values in logs.
    }
    return res.status(502).json({ error: "Unable to send your request right now. Please try again." });
  };
};
