const fs = require('fs');
const path = require('path');
const multer = require('multer');

const uploadDir = path.join(__dirname, '..', 'uploads', 'resumes');
fs.mkdirSync(uploadDir, { recursive: true });

const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, uploadDir),
  filename: (req, file, cb) => {
    const safeBase = path
      .basename(file.originalname, path.extname(file.originalname))
      .replace(/[^a-zA-Z0-9_-]/g, '_')
      .slice(0, 40);
    cb(null, `${req.user.id}_${Date.now()}_${safeBase}.pdf`);
  }
});

const fileFilter = (req, file, cb) => {
  const isPdfMime = file.mimetype === 'application/pdf';
  const isPdfExt = path.extname(file.originalname).toLowerCase() === '.pdf';
  if (isPdfMime && isPdfExt) return cb(null, true);
  return cb(new Error('Only PDF resumes are allowed'));
};

const uploadResume = multer({
  storage,
  fileFilter,
  limits: { fileSize: (Number(process.env.MAX_RESUME_MB) || 5) * 1024 * 1024 }
}).single('resume');

module.exports = { uploadResume, uploadDir };
