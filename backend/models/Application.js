const mongoose = require('mongoose');

const statusHistorySchema = new mongoose.Schema(
  {
    status: { type: String, enum: ['applied', 'shortlisted', 'rejected', 'selected'], required: true },
    at: { type: Date, default: Date.now },
    by: { type: mongoose.Schema.Types.ObjectId, ref: 'User' }
  },
  { _id: false }
);

const interviewSchema = new mongoose.Schema(
  {
    mode: { type: String, enum: ['video', 'in_person', 'phone'], default: 'video' },
    scheduledAt: { type: Date, default: null },
    durationMinutes: { type: Number, default: 30, min: 10, max: 240 },
    meetingProvider: {
      type: String,
      enum: ['zoom', 'google_meet', 'jitsi', 'custom', 'none'],
      default: 'none'
    },
    meetingLink: { type: String, trim: true, default: '' },
    meetingId: { type: String, trim: true, default: '' },
    meetingPasscode: { type: String, trim: true, default: '' },
    location: { type: String, trim: true, default: '' },
    status: {
      type: String,
      enum: ['not_scheduled', 'scheduled', 'completed', 'cancelled'],
      default: 'not_scheduled'
    },
    notes: { type: String, trim: true, default: '' }
  },
  { _id: false }
);

const applicationSchema = new mongoose.Schema(
  {
    job: { type: mongoose.Schema.Types.ObjectId, ref: 'Job', required: true, index: true },
    student: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    // denormalised so the placement cell can report company-wise without a join
    company: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    status: {
      type: String,
      enum: ['applied', 'shortlisted', 'rejected', 'selected'],
      default: 'applied',
      index: true
    },
    interviewDate: { type: Date, default: null }, // kept for quick sorting/reporting
    interview: { type: interviewSchema, default: () => ({}) },
    note: { type: String, trim: true, default: '' },
    statusHistory: { type: [statusHistorySchema], default: [] }
  },
  { timestamps: true }
);

// one application per student per job
applicationSchema.index({ job: 1, student: 1 }, { unique: true });

module.exports = mongoose.model('Application', applicationSchema);
