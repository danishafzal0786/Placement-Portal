/**
 * Single source of truth for eligibility rules.
 * Used when a student applies and when jobs are listed (so the UI can explain why not).
 */
const checkEligibility = (job, profile = {}) => {
  const reasons = [];
  const cgpa = Number(profile.cgpa || 0);
  const backlogs = Number(profile.backlogs || 0);
  const branch = String(profile.branch || '').trim();

  if (!profile.rollNumber) reasons.push('Add your roll number in the profile');
  if (!profile.resumeUrl) reasons.push('Upload your resume (PDF)');
  if (!branch) reasons.push('Set your branch in the profile');

  if (Number(job.minCGPA || 0) > cgpa) {
    reasons.push(`CGPA ${cgpa} is below the required ${job.minCGPA}`);
  }
  if (backlogs > Number(job.maxBacklogs || 0)) {
    reasons.push(`${backlogs} active backlog(s) — maximum ${job.maxBacklogs} allowed`);
  }
  const branches = (job.eligibleBranches || []).map((b) => b.toLowerCase());
  if (branches.length && branch && !branches.includes(branch.toLowerCase())) {
    reasons.push(`Branch ${branch} is not eligible for this job`);
  }
  if (job.deadline && new Date(job.deadline).getTime() < Date.now()) {
    reasons.push('Application deadline has passed');
  }
  if (job.status && job.status !== 'open') {
    reasons.push(`Job is ${job.status}`);
  }

  return { eligible: reasons.length === 0, reasons };
};

module.exports = { checkEligibility };
