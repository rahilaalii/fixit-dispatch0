// Very small rate limiter (per IP, kept in memory). Protects login and the AI chat from abuse.
module.exports = function rateLimit({ windowMs, max, message }) {
  const hits = new Map();
  setInterval(() => {
    const now = Date.now();
    for (const [k, v] of hits) if (v.reset < now) hits.delete(k);
  }, windowMs).unref();

  return (req, res, next) => {
    const now = Date.now();
    const rec = hits.get(req.ip) || { count: 0, reset: now + windowMs };
    if (rec.reset < now) { rec.count = 0; rec.reset = now + windowMs; }
    rec.count++;
    hits.set(req.ip, rec);
    if (rec.count > max) {
      return res.status(429).json({ success: false, message: message || 'Too many requests, please try again later' });
    }
    next();
  };
};
