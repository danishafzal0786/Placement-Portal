const mongoose = require('mongoose');

const activityLogSchema = new mongoose.Schema(
  {
    actor: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    actorRole: { type: String, enum: ['student', 'company', 'admin', 'system'], default: 'system' },
    action: { type: String, required: true, index: true }, // e.g. company.approved, job.created
    entity: { type: String, default: '' }, // company | student | job | application | auth
    entityId: { type: mongoose.Schema.Types.ObjectId, default: null },
    description: { type: String, default: '' },
    ip: { type: String, default: '' }
  },
  { timestamps: true }
);

activityLogSchema.index({ createdAt: -1 });

module.exports = mongoose.model('ActivityLog', activityLogSchema);
