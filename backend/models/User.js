const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');

const studentProfileSchema = new mongoose.Schema(
  {
    rollNumber: { type: String, trim: true, default: '' },
    branch: { type: String, trim: true, default: '' },
    cgpa: { type: Number, min: 0, max: 10, default: 0 },
    backlogs: { type: Number, min: 0, default: 0 },
    graduationYear: { type: Number, default: null },
    phone: { type: String, trim: true, default: '' },
    skills: { type: [String], default: [] },
    resumeUrl: { type: String, default: '' }
  },
  { _id: false }
);

const companyProfileSchema = new mongoose.Schema(
  {
    website: { type: String, trim: true, default: '' },
    industry: { type: String, trim: true, default: '' },
    hrName: { type: String, trim: true, default: '' },
    hrContact: { type: String, trim: true, default: '' },
    location: { type: String, trim: true, default: '' },
    description: { type: String, trim: true, default: '' }
  },
  { _id: false }
);

const userSchema = new mongoose.Schema(
  {
    name: { type: String, required: [true, 'Name is required'], trim: true },
    email: {
      type: String,
      required: [true, 'Email is required'],
      unique: true,
      lowercase: true,
      trim: true,
      match: [/^[^\s@]+@[^\s@]+\.[^\s@]+$/, 'Please provide a valid email address']
    },
    password: {
      type: String,
      required: [true, 'Password is required'],
      minlength: [6, 'Password must be at least 6 characters'],
      select: false
    },
    role: {
      type: String,
      enum: {
        values: ['student', 'company', 'admin'],
        message: 'Role must be student, company or admin'
      },
      required: true
    },
    // Students are usable immediately; companies must be approved by the placement cell.
    approvalStatus: {
      type: String,
      enum: ['pending', 'approved', 'rejected', 'revoked'],
      default: function defaultApproval() {
        return this.role === 'company' ? 'pending' : 'approved';
      }
    },
    isActive: { type: Boolean, default: true },
    studentProfile: { type: studentProfileSchema, default: () => ({}) },
    companyProfile: { type: companyProfileSchema, default: () => ({}) }
  },
  { timestamps: true }
);

userSchema.pre('save', async function hashPassword(next) {
  if (!this.isModified('password')) return next();
  const salt = await bcrypt.genSalt(10);
  this.password = await bcrypt.hash(this.password, salt);
  return next();
});

userSchema.methods.matchPassword = function matchPassword(entered) {
  return bcrypt.compare(entered, this.password);
};

userSchema.methods.toPublic = function toPublic() {
  const obj = this.toObject();
  delete obj.password;
  return obj;
};

module.exports = mongoose.model('User', userSchema);
module.exports.BRANCHES = ['CSE', 'IT', 'ECE', 'EEE', 'ME', 'CE', 'AIML', 'DS'];
