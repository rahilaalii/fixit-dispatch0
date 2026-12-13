// Decides which emails to send when a job is created or changes. Called from the Job model.
const { sendMail, wrap } = require('./mailer');

const APP = () => (process.env.APP_URL || 'http://localhost:5173').replace(/\/$/, '');
const fmt = (d) => new Date(d).toLocaleString('en-GB', { timeZone: 'Asia/Karachi', dateStyle: 'medium', timeStyle: 'short' });

module.exports = async function notifyJob(jobId, change) {
  const Job = require('../models/Job'); // required here to avoid a circular import
  const job = await Job.findById(jobId)
    .populate('category', 'name')
    .populate('customer', 'name email')
    .populate({ path: 'provider', populate: { path: 'user', select: 'name email' } });
  if (!job) return;

  const what = `${job.category?.name || 'Service'} in ${job.area}`;
  const when = fmt(job.scheduledAt);
  const cust = job.customer;
  const prov = job.provider?.user;
  const jobs = [];

  // A provider got this job (new job, or passed on from another provider)
  if (prov && (change.isNew || change.providerChanged) && job.status === 'assigned') {
    jobs.push(sendMail({
      to: prov.email, name: prov.name, subject: `New ${job.urgency} urgency job: ${what}`,
      html: wrap('You have a new job', [`<b>${what}</b>`, `When: ${when}`, `Problem: ${job.description}`, `Urgency: <b>${job.urgency}</b>${job.urgency === 'High' ? ' (please accept within 15 minutes)' : ''}`], `${APP()}/provider`, 'Open my queue'),
    }));
  }

  if (cust) {
    if (change.isNew) {
      jobs.push(sendMail({
        to: cust.email, name: cust.name, subject: `We received your request: ${what}`,
        html: wrap('Request received', [`<b>${what}</b>`, `When: ${when}`, prov ? `Technician: <b>${prov.name}</b>` : 'We are finding a technician for you.'], `${APP()}/customer`, 'Track my job'),
      }));
    } else if (change.providerChanged && prov) {
      jobs.push(sendMail({
        to: cust.email, name: cust.name, subject: `Your technician was updated: ${what}`,
        html: wrap('Technician updated', [`<b>${what}</b>`, `Your new technician is <b>${prov.name}</b>.`], `${APP()}/customer`, 'Track my job'),
      }));
    } else if (change.statusChanged) {
      const msg = {
        accepted: ['Technician accepted', `${prov?.name || 'Your technician'} accepted your job.`],
        in_progress: ['Work has started', `${prov?.name || 'Your technician'} has started the work.`],
        completed: ['Job completed', 'Your job is completed. Please rate the technician.'],
        cancelled: ['Job cancelled', 'Your job was cancelled.'],
      }[job.status];
      if (msg) {
        jobs.push(sendMail({
          to: cust.email, name: cust.name, subject: `${msg[0]}: ${what}`,
          html: wrap(msg[0], [`<b>${what}</b>`, msg[1]], `${APP()}/customer`, job.status === 'completed' ? 'Rate now' : 'Open my jobs'),
        }));
      }
    }
  }
  // The customer cancelled: tell the provider too
  if (!change.isNew && change.statusChanged && job.status === 'cancelled' && prov) {
    jobs.push(sendMail({
      to: prov.email, name: prov.name, subject: `Job cancelled: ${what}`,
      html: wrap('Job cancelled', [`<b>${what}</b> (${when}) was cancelled.`], `${APP()}/provider`, 'Open my queue'),
    }));
  }
  await Promise.allSettled(jobs).then((r) => r.filter((x) => x.status === 'rejected').forEach((x) => console.error('mail error:', x.reason.message)));
};
