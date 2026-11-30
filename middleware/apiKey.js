// Protects the automation routes. n8n must send the secret in the "x-api-key" header.
const crypto = require('crypto');

module.exports = (req, res, next) => {
  const expected = process.env.AUTOMATION_API_KEY;
  if (!expected) {
    return res.status(500).json({ success: false, message: 'AUTOMATION_API_KEY is not set in .env' });
  }
  const given = String(req.headers['x-api-key'] || '');
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  // timingSafeEqual needs the same length, so check that first
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return res.status(401).json({ success: false, message: 'Invalid API key' });
  }
  next();
};
