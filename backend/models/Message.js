const mongoose = require('mongoose');

const messageSchema = new mongoose.Schema(
  {
    application: { type: mongoose.Schema.Types.ObjectId, ref: 'Application', required: true, index: true },
    job: { type: mongoose.Schema.Types.ObjectId, ref: 'Job', required: true },
    student: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    company: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    sender: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    senderRole: { type: String, enum: ['student', 'company'], required: true },
    body: { type: String, required: [true, 'Message cannot be empty'], trim: true, maxlength: 1000 },
    readByStudent: { type: Boolean, default: false },
    readByCompany: { type: Boolean, default: false }
  },
  { timestamps: true }
);

messageSchema.index({ application: 1, createdAt: 1 });

module.exports = mongoose.model('Message', messageSchema);
