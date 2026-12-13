const mongoose = require('mongoose');
const notifyJob = require('../utils/notifyJob');

const jobSchema = new mongoose.Schema({
  customer: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  category: { type: mongoose.Schema.Types.ObjectId, ref: 'Category', required: true },
  provider: { type: mongoose.Schema.Types.ObjectId, ref: 'Provider', default: null },
  description: { type: String, required: [true, 'Please describe the problem'], trim: true, minlength: [5, 'Description is too short'] },
  area: { type: String, required: [true, 'Area is required'], trim: true },
  address: { type: String, trim: true },
  scheduledAt: { type: Date, required: [true, 'Please choose a time'] }, // always start of an hour
  urgency: { type: String, enum: ['High', 'Medium', 'Low'], default: 'Medium' },
  urgencyRank: { type: Number, default: 2 },        // 3 = High, 2 = Medium, 1 = Low (used for sorting)
  urgencyReason: { type: String },
  status: { type: String, enum: ['requested', 'assigned', 'accepted', 'in_progress', 'completed', 'cancelled'], default: 'requested' },
  declinedBy: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Provider' }],
  offerExpiresAt: { type: Date, default: null },    // for High jobs: 15-minute accept window
  source: { type: String, enum: ['web', 'whatsapp'], default: 'web' },
  statusHistory: [{
    status: String,
    note: String,
    at: { type: Date, default: Date.now },
  }],
}, { timestamps: true });

jobSchema.index({ provider: 1, scheduledAt: 1, status: 1 });

// Before saving: remember what changed (new job? new status? new provider?)
jobSchema.pre('save', async function () {
  const prev = this.isNew ? null : await this.constructor.findById(this._id).select('status provider').lean();
  this.$locals.change = {
    isNew: this.isNew,
    statusChanged: this.isNew || (prev && prev.status !== this.status),
    providerChanged: this.isNew || (prev && String(prev.provider || '') !== String(this.provider || '')),
  };
});

// After saving: send emails in the background (an email problem never breaks the booking)
jobSchema.post('save', function (doc) {
  const change = doc.$locals.change;
  if (change && (change.isNew || change.statusChanged || change.providerChanged)) {
    notifyJob(doc._id, change).catch((e) => console.error('notify error:', e.message));
  }
});

module.exports = mongoose.model('Job', jobSchema);
