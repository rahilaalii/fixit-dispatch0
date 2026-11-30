// Endpoints used by n8n (the automation tool). They are protected by an API key, not by user login.
const crypto = require('crypto');
const User = require('../models/User');
const Category = require('../models/Category');
const Provider = require('../models/Provider');
const Job = require('../models/Job');
const asyncHandler = require('../utils/asyncHandler');
const escapeRegex = require('../utils/escapeRegex');
const { scoreUrgency, RANK } = require('../utils/urgency');
const { findBestProvider } = require('./jobController');

const populateJob = (q) => q
  .populate('category', 'name')
  .populate('customer', 'name phone')
  .populate({ path: 'provider', populate: { path: 'user', select: 'name phone' } });

const normalizeSlot = (d) => { const s = new Date(d); s.setMinutes(0, 0, 0); return s; };

// Gives the job to a provider. High urgency jobs get a fresh 15 minute accept window.
function assignTo(job, provider, note) {
  job.provider = provider._id;
  job.status = 'assigned';
  job.offerExpiresAt = job.urgency === 'High' ? new Date(Date.now() + 15 * 60 * 1000) : null;
  job.statusHistory.push({ status: 'assigned', note });
}

// A WhatsApp customer is identified by phone number. Create the account on first message.
async function customerByPhone(phone, name) {
  const clean = String(phone || '').replace(/\D/g, '');
  if (clean.length < 8) return null;
  let user = await User.findOne({ phone: clean, role: 'customer' });
  if (!user) {
    user = await User.create({
      name: name || `WhatsApp ${clean.slice(-4)}`,
      email: `wa${clean}@whatsapp.local`,
      password: crypto.randomBytes(12).toString('hex'), // random, this account logs in only through WhatsApp
      role: 'customer',
      phone: clean,
    });
  }
  return user;
}

// GET /api/automation/meta  (service names and areas, for the AI prompt)
exports.meta = asyncHandler(async (req, res) => {
  const categories = await Category.find().sort('name');
  const providers = await Provider.find({}, 'areas');
  const areas = [...new Set(providers.flatMap((p) => p.areas))].sort();
  res.json({ success: true, categories: categories.map((c) => c.name), areas });
});

// POST /api/automation/jobs
// body: { phone, name?, category (name or id), description, area, scheduledAt, urgency?, urgencyReason? }
exports.createJob = asyncHandler(async (req, res) => {
  const { phone, name, category, description, area, scheduledAt, address } = req.body;
  if (!phone || !category || !description || !area || !scheduledAt) {
    return res.status(400).json({ success: false, message: 'phone, category, description, area and scheduledAt are required' });
  }
  const customer = await customerByPhone(phone, name);
  if (!customer) return res.status(400).json({ success: false, message: 'Invalid phone number' });

  const cat = /^[0-9a-fA-F]{24}$/.test(category)
    ? await Category.findById(category)
    : await Category.findOne({ name: new RegExp(`^${escapeRegex(category)}$`, 'i') });
  if (!cat) return res.status(404).json({ success: false, message: `Category not found: ${category}` });

  const slot = normalizeSlot(scheduledAt);
  if (isNaN(slot.getTime()) || slot <= new Date()) {
    return res.status(400).json({ success: false, message: 'scheduledAt must be a valid time in the future' });
  }

  // The AI (Gemini in n8n) may send its own urgency. If not, use our keyword rules.
  const fallback = scoreUrgency(description);
  const urgency = RANK[req.body.urgency] ? req.body.urgency : fallback.urgency;
  const reason = RANK[req.body.urgency] ? (req.body.urgencyReason || 'Set by AI') : fallback.reason;

  const job = new Job({
    customer: customer._id, category: cat._id, description, area, address, scheduledAt: slot,
    urgency, urgencyRank: RANK[urgency], urgencyReason: reason, source: 'whatsapp',
    statusHistory: [{ status: 'requested', note: 'Created from WhatsApp' }],
  });
  const provider = await findBestProvider({ categoryId: cat._id, area, slot });
  if (provider) assignTo(job, provider, 'Assigned automatically');
  await job.save();

  res.status(201).json({
    success: true,
    message: provider ? 'Job created and assigned' : 'Job created, no provider free yet',
    job: await populateJob(Job.findById(job._id)),
  });
});

// GET /api/automation/jobs/:id  (with phone numbers, so n8n can send WhatsApp messages)
exports.getJob = asyncHandler(async (req, res) => {
  const job = await populateJob(Job.findById(req.params.id));
  if (!job) return res.status(404).json({ success: false, message: 'Job not found' });
  res.json({ success: true, job });
});

// PATCH /api/automation/jobs/:id/urgency  { urgency, reason }
exports.setUrgency = asyncHandler(async (req, res) => {
  const { urgency, reason } = req.body;
  if (!RANK[urgency]) return res.status(400).json({ success: false, message: 'urgency must be High, Medium or Low' });
  const job = await Job.findByIdAndUpdate(req.params.id,
    { urgency, urgencyRank: RANK[urgency], urgencyReason: reason || 'Set by AI' }, { new: true });
  if (!job) return res.status(404).json({ success: false, message: 'Job not found' });
  res.json({ success: true, job });
});

// GET /api/automation/expired  (High jobs that nobody accepted within 15 minutes)
exports.expired = asyncHandler(async (req, res) => {
  const jobs = await populateJob(Job.find({
    status: 'assigned', urgency: 'High', offerExpiresAt: { $ne: null, $lt: new Date() },
  }));
  res.json({ success: true, count: jobs.length, jobs });
});

// POST /api/automation/jobs/:id/reassign  (offer the job to the next best provider)
exports.reassign = asyncHandler(async (req, res) => {
  const job = await Job.findById(req.params.id);
  if (!job) return res.status(404).json({ success: false, message: 'Job not found' });
  if (job.status !== 'assigned') {
    return res.status(400).json({ success: false, message: `Job is ${job.status}, nothing to reassign` });
  }
  const oldProvider = job.provider;
  if (oldProvider) job.declinedBy.push(oldProvider);
  job.provider = null;
  job.status = 'requested';
  job.offerExpiresAt = null;
  job.statusHistory.push({ status: 'requested', note: 'Not accepted in time, reassigning' });

  const next = await findBestProvider({ categoryId: job.category, area: job.area, slot: job.scheduledAt, excludeIds: job.declinedBy });
  if (next) assignTo(job, next, 'Reassigned automatically');
  await job.save();

  res.json({
    success: true,
    message: next ? 'Job passed to the next provider' : 'No other provider is free, admin must assign',
    job: await populateJob(Job.findById(job._id)),
  });
});
