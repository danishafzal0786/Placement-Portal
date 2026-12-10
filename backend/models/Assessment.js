const mongoose = require('mongoose');

const questionSchema = new mongoose.Schema(
  {
    text: { type: String, required: [true, 'Question text is required'], trim: true },
    options: {
      type: [String],
      validate: {
        validator: (arr) => Array.isArray(arr) && arr.length >= 2 && arr.length <= 6,
        message: 'Each question needs between 2 and 6 options'
      }
    },
    correctIndex: { type: Number, required: true, min: 0 },
    marks: { type: Number, default: 1, min: 1, max: 10 }
  },
  { _id: false }
);

const assessmentSchema = new mongoose.Schema(
  {
    job: { type: mongoose.Schema.Types.ObjectId, ref: 'Job', required: true, unique: true },
    company: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    title: { type: String, required: true, trim: true },
    instructions: { type: String, trim: true, default: '' },
    durationMinutes: { type: Number, default: 20, min: 5, max: 180 },
    passMark: { type: Number, default: 50, min: 0, max: 100 }, // percentage needed to pass
    questions: {
      type: [questionSchema],
      validate: {
        validator: (arr) => Array.isArray(arr) && arr.length > 0 && arr.length <= 50,
        message: 'An assessment needs between 1 and 50 questions'
      }
    },
    isActive: { type: Boolean, default: true }
  },
  { timestamps: true }
);

assessmentSchema.virtual('totalMarks').get(function totalMarks() {
  return (this.questions || []).reduce((sum, q) => sum + (Number(q.marks) || 1), 0);
});

assessmentSchema.set('toJSON', { virtuals: true });
assessmentSchema.set('toObject', { virtuals: true });

module.exports = mongoose.model('Assessment', assessmentSchema);
