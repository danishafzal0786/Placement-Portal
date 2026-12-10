const mongoose = require('mongoose');

const jobSchema = new mongoose.Schema(
  {
    company: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    title: { type: String, required: [true, 'Job title is required'], trim: true },
    description: { type: String, trim: true, default: '' },
    location: { type: String, trim: true, default: '' },
    jobType: {
      type: String,
      enum: ['Full-time', 'Internship', 'Internship + PPO', 'Part-time'],
      default: 'Full-time'
    },
    package: { type: Number, min: 0, default: 0 }, // LPA
    openings: { type: Number, min: 1, default: 1 },

    // eligibility rules checked by the server on every application
    minCGPA: { type: Number, min: 0, max: 10, default: 0 },
    maxBacklogs: { type: Number, min: 0, default: 0 },
    eligibleBranches: { type: [String], default: [] }, // empty = all branches

    // when true, students must pass the screening test before they can apply
    assessmentRequired: { type: Boolean, default: false },

    deadline: { type: Date, required: [true, 'Application deadline is required'] },
    status: { type: String, enum: ['open', 'closed', 'removed'], default: 'open' }
  },
  { timestamps: true }
);

jobSchema.virtual('isExpired').get(function isExpired() {
  return new Date(this.deadline).getTime() < Date.now();
});

jobSchema.set('toJSON', { virtuals: true });
jobSchema.set('toObject', { virtuals: true });

module.exports = mongoose.model('Job', jobSchema);
