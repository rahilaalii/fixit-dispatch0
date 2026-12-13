// Public AI chat assistant (works on the live website, no login needed).
// It never creates a job. It understands the problem and suggests the service, urgency and a booking link.
const Category = require('../models/Category');
const Provider = require('../models/Provider');
const asyncHandler = require('../utils/asyncHandler');
const matchCategory = require('../utils/matchCategory');
const { scoreUrgency } = require('../utils/urgency');

const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Karachi' });

exports.chat = asyncHandler(async (req, res) => {
  const incoming = Array.isArray(req.body.messages) ? req.body.messages : [];
  const messages = incoming
    .slice(-10)
    .map((m) => ({ role: m.role === 'assistant' ? 'Assistant' : 'Customer', text: String(m.text || '').slice(0, 500) }))
    .filter((m) => m.text.trim());
  const last = [...messages].reverse().find((m) => m.role === 'Customer');
  if (!last) return res.status(400).json({ success: false, message: 'Please write a message' });

  const categories = await Category.find().sort('name');
  const areas = [...new Set((await Provider.find({}, 'areas')).flatMap((p) => p.areas))].sort();

  // Fallback (no AI key, or the AI failed): simple keyword matching
  const fallback = () => {
    const cat = matchCategory(messages.map((m) => m.text).join(' '), categories);
    const u = scoreUrgency(last.text);
    return {
      reply: cat
        ? `This looks like a ${cat.name} job (${u.urgency} urgency). You can book it with the button below.`
        : 'Please tell me more: what is broken, and which service do you need?',
      suggestion: { category: cat ? { _id: cat._id, name: cat.name } : null, urgency: u.urgency, urgencyReason: u.reason, description: last.text },
      handoff: false,
    };
  };

  const key = process.env.GEMINI_API_KEY;
  if (!key) return res.json({ success: true, ...fallback(), ai: false });

  const prompt = `You are the chat assistant of FixIt Dispatch, a home service booking website (plumber, electrician, AC technician, appliance repair, carpenter, painter). Customers write in English or Roman Urdu. Today is ${today()} (Pakistan time).
Available services: ${categories.map((c) => c.name).join(', ')}
Available areas: ${areas.join(', ')}

Business information (answer questions ONLY from this text, never guess):
- Bookings are one hour slots between 8am and 8pm. Customers book on this website.
- Price ranges (inspection and labour, parts extra): Plumber Rs 1500 to 4000, Electrician Rs 1000 to 3500, AC Technician Rs 2000 to 6000, Appliance Repair Rs 1500 to 5000, Carpenter Rs 2000 to 6000, Painter quote after visit.
- Cancellation is free before the technician accepts.
- Urgent jobs are handled first.

Conversation so far:
${messages.map((m) => `${m.role}: ${m.text}`).join('\n')}

Reply with ONLY a JSON object with these keys:
- category: exactly one of the available services, or null
- description: short English summary of the problem, or null
- urgency: "High" if danger or heavy damage (burst pipe, sparks, gas, no water at all, fire, flooding), "Low" if minor or routine, else "Medium"
- urgencyReason: one short sentence
- handoff: true if the customer is angry, or asks something not covered by the business information
- reply: a short, friendly reply in the same language as the customer. If a service is clear, say it and tell them to use the Book button below. If you do not know, say so honestly.`;

  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 15000);
    const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${process.env.GEMINI_MODEL || 'gemini-flash-latest'}:generateContent`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-goog-api-key': key },
      body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }], generationConfig: { responseMimeType: 'application/json', temperature: 0.3 } }),
      signal: ctrl.signal,
    });
    clearTimeout(timer);
    if (!r.ok) throw new Error(`Gemini ${r.status}`);
    const data = await r.json();
    const ai = JSON.parse(String(data.candidates[0].content.parts[0].text).replace(/```json|```/g, '').trim());
    const norm = (s) => String(s || '').toLowerCase().trim();
    const cat = categories.find((c) => norm(c.name) === norm(ai.category));
    const urgency = ['High', 'Medium', 'Low'].includes(ai.urgency) ? ai.urgency : 'Medium';
    res.json({
      success: true, ai: true,
      reply: String(ai.reply || '').slice(0, 800) || 'How can I help you?',
      suggestion: { category: cat ? { _id: cat._id, name: cat.name } : null, urgency, urgencyReason: ai.urgencyReason || '', description: ai.description || last.text },
      handoff: !!ai.handoff,
    });
  } catch (e) {
    console.error('chat AI error:', e.message);
    res.json({ success: true, ...fallback(), ai: false });
  }
});
