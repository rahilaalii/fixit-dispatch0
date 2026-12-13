// Sends email through Brevo's HTTP API (no extra npm package needed, Node 18+ has fetch).
// If BREVO_API_KEY is not set, emails are skipped and the app keeps working.
const KEY = () => process.env.BREVO_API_KEY;

async function sendMail({ to, name, subject, html }) {
  if (!KEY()) { console.log('[mail skipped: BREVO_API_KEY not set]', subject); return false; }
  if (!to || to.endsWith('@whatsapp.local')) return false;

  // For demos: send every email to one address you can read (MAIL_TEST_TO in .env)
  const test = process.env.MAIL_TEST_TO;
  const recipient = test || to;
  const finalSubject = test ? `${subject} [to: ${to}]` : subject;

  const res = await fetch('https://api.brevo.com/v3/smtp/email', {
    method: 'POST',
    headers: { 'api-key': KEY(), 'content-type': 'application/json', accept: 'application/json' },
    body: JSON.stringify({
      sender: { name: process.env.MAIL_FROM_NAME || 'FixIt Dispatch', email: process.env.MAIL_FROM },
      to: [{ email: recipient, name: name || recipient }],
      subject: finalSubject,
      htmlContent: html,
    }),
  });
  if (!res.ok) throw new Error(`Brevo ${res.status}: ${await res.text()}`);
  return true;
}

// Simple, clean email layout
const wrap = (title, lines, link, linkText) => `
<div style="font-family:Arial,sans-serif;max-width:520px;margin:auto;border:1px solid #e2e8f0;border-radius:12px;overflow:hidden">
  <div style="background:#1d4ed8;color:#fff;padding:16px 20px;font-size:18px;font-weight:bold">FixIt Dispatch</div>
  <div style="padding:20px;color:#1e293b">
    <h2 style="margin:0 0 12px">${title}</h2>
    ${lines.map((l) => `<p style="margin:6px 0">${l}</p>`).join('')}
    ${link ? `<p style="margin-top:18px"><a href="${link}" style="background:#f97316;color:#fff;padding:10px 18px;border-radius:8px;text-decoration:none">${linkText}</a></p>` : ''}
  </div>
</div>`;

module.exports = { sendMail, wrap };
