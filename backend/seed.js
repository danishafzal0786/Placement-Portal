/**
 * Seed script — creates the placement-cell admin plus a full demo campus:
 * 40 students, 10 companies, 14 jobs, ~150 applications spread over 6 months,
 * screening tests with attempts, video interviews, chat messages, notifications
 * and an audit trail. Every dashboard has something to show.
 *
 * Usage:  npm run seed
 */
require('dotenv').config();

const mongoose = require('mongoose');
const connectDB = require('./config/db');
const User = require('./models/User');
const Job = require('./models/Job');
const Application = require('./models/Application');
const Assessment = require('./models/Assessment');
const AssessmentAttempt = require('./models/AssessmentAttempt');
const Message = require('./models/Message');
const Notification = require('./models/Notification');
const ActivityLog = require('./models/ActivityLog');

const daysAgo = (n) => new Date(Date.now() - n * 24 * 60 * 60 * 1000);
const daysAhead = (n) => new Date(Date.now() + n * 24 * 60 * 60 * 1000);

// deterministic pseudo random so re-seeding looks the same
let seedValue = 42;
const rand = () => {
  seedValue = (seedValue * 9301 + 49297) % 233280;
  return seedValue / 233280;
};
const pick = (arr) => arr[Math.floor(rand() * arr.length)];
const between = (min, max) => Number((min + rand() * (max - min)).toFixed(2));

const FIRST = ['Asad', 'Neha', 'Rahul', 'Sneha', 'Arjun', 'Fatima', 'Karan', 'Divya', 'Imran', 'Priyanka', 'Vikram', 'Ananya', 'Rohan', 'Isha', 'Aditya', 'Meera', 'Zaid', 'Tanvi', 'Nikhil', 'Shreya', 'Yash', 'Pooja', 'Aman', 'Ritika', 'Sahil', 'Nandini', 'Farhan', 'Kritika', 'Dev', 'Ayesha', 'Manav', 'Sanya', 'Harsh', 'Ishita', 'Kabir', 'Aarohi', 'Rehan', 'Diya', 'Omkar', 'Zoya'];
const LAST = ['Jamal', 'Verma', 'Singh', 'Iyer', 'Mehta', 'Khan', 'Patel', 'Nair', 'Sheikh', 'Rao', 'Joshi', 'Das', 'Kulkarni', 'Bose', 'Chopra', 'Reddy', 'Gupta', 'Menon', 'Sharma', 'Bhatt'];
const BRANCHES = ['CSE', 'IT', 'ECE', 'EEE', 'ME', 'AIML', 'DS'];
const SKILLS = ['JavaScript', 'Node.js', 'React', 'Python', 'Java', 'SQL', 'MongoDB', 'Docker', 'PyTorch', 'Figma', 'Go', 'AWS'];

const COMPANIES = [
  ['Acme Technologies', 'hr@acmetech.com', 'approved', 'Software', 'Bengaluru', 'Priya Sharma'],
  ['Nimbus Cloud', 'talent@nimbuscloud.com', 'approved', 'Cloud / DevOps', 'Pune', 'Rohit Bansal'],
  ['Vertex Analytics', 'careers@vertex.io', 'approved', 'Analytics', 'Gurugram', 'Meera Krishnan'],
  ['Bluewave Fintech', 'jobs@bluewave.in', 'approved', 'Fintech', 'Mumbai', 'Anil Kapoor'],
  ['Kite Mobility', 'hr@kitemobility.com', 'approved', 'EV / Mobility', 'Chennai', 'Sneha Rathi'],
  ['Lumen Health', 'people@lumenhealth.in', 'approved', 'HealthTech', 'Hyderabad', 'Dr. Ravi Menon'],
  ['Orbit Systems', 'jobs@orbitsys.com', 'rejected', 'Hardware', 'Chennai', 'Sandeep Kumar'],
  ['Zenith Labs', 'hr@zenithlabs.com', 'pending', 'Data Science', 'Hyderabad', 'Arun Rao'],
  ['Pixel Forge', 'hello@pixelforge.studio', 'pending', 'Design / Media', 'Remote', 'Naina Shah'],
  ['Stratos Energy', 'careers@stratos.energy', 'approved', 'Clean Energy', 'Ahmedabad', 'Vivek Patel']
];

const JOBS = [
  ['Software Engineer Trainee', 'Acme Technologies', 6.5, 7, 0, ['CSE', 'IT'], 21, 'Bengaluru', 5, 'Work on our backend platform (Node.js + MongoDB). Two rounds: online test, technical interview.'],
  ['Frontend Developer', 'Acme Technologies', 5.5, 6.5, 0, ['CSE', 'IT', 'AIML'], 12, 'Remote', 3, 'React + TypeScript product team.'],
  ['Cloud Engineer Intern', 'Nimbus Cloud', 4.0, 7.5, 0, ['CSE', 'IT', 'ECE'], 9, 'Pune', 6, 'Six month internship with PPO. AWS, Kubernetes.'],
  ['Site Reliability Engineer', 'Nimbus Cloud', 8.5, 7.8, 0, ['CSE', 'IT', 'ECE'], 16, 'Pune', 2, 'Own uptime for a multi-region platform.'],
  ['Data Analyst', 'Vertex Analytics', 7.2, 8.0, 0, ['CSE', 'IT', 'DS', 'AIML'], 18, 'Gurugram', 4, 'SQL, Python, dashboards. Client-facing role.'],
  ['ML Engineer', 'Vertex Analytics', 9.5, 8.5, 0, ['AIML', 'DS', 'CSE'], 25, 'Gurugram', 2, 'Model training and deployment.'],
  ['Backend Engineer (Payments)', 'Bluewave Fintech', 11.0, 8.2, 0, ['CSE', 'IT'], 20, 'Mumbai', 2, 'High-throughput payment rails in Go and Java.'],
  ['Risk Analyst', 'Bluewave Fintech', 8.0, 7.5, 0, ['CSE', 'DS', 'IT'], 15, 'Mumbai', 3, 'Credit risk modelling and fraud detection.'],
  ['Embedded Engineer', 'Kite Mobility', 7.5, 6.8, 1, ['ECE', 'EEE'], 14, 'Chennai', 4, 'Battery management firmware for two-wheelers.'],
  ['Product Designer', 'Kite Mobility', 6.0, 6.0, 0, ['CSE', 'IT', 'AIML'], 10, 'Chennai', 2, 'Mobile app design, design systems.'],
  ['Health Data Engineer', 'Lumen Health', 9.0, 7.5, 0, ['CSE', 'DS', 'AIML'], 22, 'Hyderabad', 2, 'FHIR pipelines and clinical data lakes.'],
  ['Graduate Trainee (Core)', 'Nimbus Cloud', 5.0, 6.0, 1, ['ECE', 'EEE', 'ME'], 6, 'Pune', 8, 'Infrastructure operations rotation programme.'],
  ['Solar Systems Engineer', 'Stratos Energy', 6.8, 6.5, 0, ['EEE', 'ME'], 11, 'Ahmedabad', 3, 'Design and commission rooftop solar plants.'],
  ['Business Analyst', 'Stratos Energy', 7.0, 7.0, 0, ['CSE', 'IT', 'DS'], 17, 'Ahmedabad', 2, 'Market modelling for renewable projects.']
];

const QUESTIONS = [
  ['Which HTTP status code means "created successfully"?', ['200', '201', '204', '302'], 1],
  ['In MongoDB, which operation adds a new document?', ['find()', 'insertOne()', 'updateOne()', 'aggregate()'], 1],
  ['What does a JWT primarily carry?', ['Encrypted rows', 'Signed claims about the user', 'A binary file', 'A CSS theme'], 1],
  ['Which of these is NOT a JavaScript primitive?', ['string', 'number', 'boolean', 'array'], 3],
  ['Big-O of binary search on a sorted array of n items?', ['O(1)', 'O(log n)', 'O(n)', 'O(n log n)'], 1],
  ['Which index speeds up a range query on a date column?', ['Hash index', 'B-tree index', 'Text index', 'Sparse index'], 1]
];

const run = async () => {
  await connectDB();

  const adminEmail = (process.env.ADMIN_EMAIL || 'admin@college.edu').toLowerCase();
  const adminPassword = process.env.ADMIN_PASSWORD || 'Admin@12345';

  // ---------- admin ----------
  let admin = await User.findOne({ email: adminEmail });
  if (!admin) {
    admin = await User.create({
      name: process.env.ADMIN_NAME || 'Placement Cell',
      email: adminEmail,
      password: adminPassword,
      role: 'admin',
      approvalStatus: 'approved'
    });
    console.log(`Admin created: ${adminEmail} / ${adminPassword}`);
  }

  // ---------- students ----------
  const students = [];
  for (let i = 0; i < FIRST.length; i += 1) {
    const name = `${FIRST[i]} ${LAST[i % LAST.length]}`;
    const email = i === 0 ? 'asad@college.edu' : `${FIRST[i].toLowerCase()}${i}@college.edu`;
    let user = await User.findOne({ email });
    if (!user) {
      user = await User.create({
        name,
        email,
        password: 'Student@123',
        role: 'student',
        approvalStatus: 'approved',
        studentProfile: {
          rollNumber: `2023-310-${String(10 + i).padStart(3, '0')}`,
          branch: BRANCHES[i % BRANCHES.length],
          cgpa: between(6.2, 9.4),
          backlogs: rand() > 0.85 ? 1 : 0,
          graduationYear: 2027,
          phone: '+91 90000 00000',
          skills: [pick(SKILLS), pick(SKILLS), pick(SKILLS)].filter((v, idx, a) => a.indexOf(v) === idx)
        }
      });
    }
    students.push(user);
  }
  console.log(`Students ready: ${students.length} (password Student@123)`);

  // ---------- companies ----------
  const companies = {};
  for (const [name, email, status, industry, location, hrName] of COMPANIES) {
    let company = await User.findOne({ email });
    if (!company) {
      company = await User.create({
        name,
        email,
        password: 'Company@123',
        role: 'company',
        approvalStatus: status,
        companyProfile: {
          industry,
          location,
          hrName,
          hrContact: '+91 90000 11111',
          website: `https://${email.split('@')[1]}`,
          description: `${name} hires from campus every year across engineering and data roles.`
        }
      });
    }
    companies[name] = company;
  }
  console.log(`Companies ready: ${Object.keys(companies).length} (password Company@123)`);

  // ---------- jobs ----------
  const jobs = [];
  for (const [title, companyName, pkg, minCGPA, maxBacklogs, branches, deadlineInDays, location, openings, description] of JOBS) {
    const company = companies[companyName];
    let job = await Job.findOne({ company: company._id, title });
    if (!job) {
      job = await Job.create({
        company: company._id,
        title,
        description,
        location,
        jobType: title.includes('Intern') ? 'Internship + PPO' : 'Full-time',
        package: pkg,
        openings,
        minCGPA,
        maxBacklogs,
        eligibleBranches: branches,
        deadline: daysAhead(deadlineInDays)
      });
    }
    jobs.push(job);
  }
  console.log(`Jobs ready: ${jobs.length}`);

  // ---------- applications ----------
  const statuses = ['applied', 'applied', 'applied', 'shortlisted', 'shortlisted', 'rejected', 'selected'];
  let createdApps = 0;

  for (let i = 0; i < students.length; i += 1) {
    const student = students[i];
    const eligibleJobs = jobs.filter(
      (j) =>
        student.studentProfile.cgpa >= j.minCGPA &&
        student.studentProfile.backlogs <= j.maxBacklogs &&
        (!j.eligibleBranches.length || j.eligibleBranches.includes(student.studentProfile.branch))
    );

    const count = Math.min(eligibleJobs.length, 2 + Math.floor(rand() * 4));
    const picked = [...eligibleJobs].sort(() => rand() - 0.5).slice(0, count);

    for (let k = 0; k < picked.length; k += 1) {
      const job = picked[k];
      const exists = await Application.findOne({ job: job._id, student: student._id });
      if (exists) continue;

      // top performers get more offers
      const strong = student.studentProfile.cgpa >= 8.2;
      const status = strong && rand() > 0.35 ? pick(['selected', 'shortlisted', 'selected']) : pick(statuses);

      const application = await Application.create({
        job: job._id,
        student: student._id,
        company: job.company,
        status,
        interviewDate: ['shortlisted', 'selected'].includes(status) ? daysAhead(2 + k) : null,
        statusHistory: [
          { status: 'applied', at: daysAgo(30 - k), by: student._id },
          ...(status !== 'applied' ? [{ status, at: daysAgo(12 - k), by: admin._id }] : [])
        ]
      });

      const backdate = daysAgo(Math.floor(150 - i * 3.2 - k * 4));
      await Application.collection.updateOne(
        { _id: application._id },
        { $set: { createdAt: backdate, updatedAt: backdate } }
      );
      createdApps += 1;
    }
  }
  console.log(`Applications ready: ${createdApps} new`);

  // ---------- screening tests ----------
  const testedJobs = [jobs[0], jobs[4], jobs[6]];
  const assessments = [];
  for (const job of testedJobs) {
    let assessment = await Assessment.findOne({ job: job._id });
    if (!assessment) {
      assessment = await Assessment.create({
        job: job._id,
        company: job.company,
        title: `${job.title} · Online Screening Test`,
        instructions: '15 minutes, 4 questions, no negative marking. You need 60% to unlock the apply button.',
        durationMinutes: 15,
        passMark: 60,
        questions: QUESTIONS.slice(0, 4).map(([text, options, correctIndex]) => ({
          text,
          options,
          correctIndex,
          marks: 2
        }))
      });
      job.assessmentRequired = true;
      await job.save();
    }
    assessments.push(assessment);
  }
  console.log(`Screening tests ready: ${assessments.length}`);

  // attempts for the first test
  for (let i = 0; i < 12; i += 1) {
    const student = students[i];
    const assessment = assessments[0];
    const exists = await AssessmentAttempt.findOne({ assessment: assessment._id, student: student._id });
    if (exists) continue;

    const right = 1 + Math.floor(rand() * 4);
    const answers = assessment.questions.map((q, idx) => ({
      questionIndex: idx,
      selectedIndex: idx < right ? q.correctIndex : (q.correctIndex + 1) % q.options.length
    }));
    const totalMarks = assessment.questions.reduce((s, q) => s + (q.marks || 1), 0);
    const score = answers.reduce(
      (s, a, idx) => (a.selectedIndex === assessment.questions[idx].correctIndex ? s + (assessment.questions[idx].marks || 1) : s),
      0
    );
    const percentage = Number(((score / totalMarks) * 100).toFixed(2));

    await AssessmentAttempt.create({
      assessment: assessment._id,
      job: assessment.job,
      company: assessment.company,
      student: student._id,
      answers,
      score,
      totalMarks,
      percentage,
      passed: percentage >= assessment.passMark,
      status: 'submitted',
      startedAt: daysAgo(9),
      expiresAt: daysAgo(9),
      submittedAt: daysAgo(9)
    });
  }
  console.log('Assessment attempts ready');

  // ---------- interviews ----------
  const interviewApps = await Application.find({ status: { $in: ['shortlisted', 'selected'] } }).limit(18);
  const demoLinks = [
    { provider: 'google_meet', link: 'https://meet.google.com/abc-defg-hij' },
    { provider: 'zoom', link: 'https://zoom.us/j/91234567890?pwd=demoPasscode' },
    { provider: 'none', link: '' }
  ];

  for (let i = 0; i < interviewApps.length; i += 1) {
    const app = interviewApps[i];
    if (app.interview && app.interview.status === 'scheduled') continue;
    const when = daysAhead(1 + (i % 9));
    const choice = demoLinks[i % demoLinks.length];

    app.interview = {
      mode: choice.provider === 'none' ? 'in_person' : 'video',
      scheduledAt: when,
      durationMinutes: 30,
      meetingProvider: choice.provider,
      meetingLink: choice.link,
      meetingId: choice.provider === 'zoom' ? '91234567890' : '',
      meetingPasscode: choice.provider === 'zoom' ? 'demoPasscode' : '',
      location: choice.provider === 'none' ? 'Placement Cell, Block B' : '',
      status: 'scheduled',
      notes: 'Bring your resume and college ID.'
    };
    app.interviewDate = when;
    await app.save();
  }
  console.log('Interviews ready (demo Meet / Zoom links)');

  // ---------- messages ----------
  if ((await Message.countDocuments({})) === 0) {
    const chatApps = await Application.find({ status: { $in: ['shortlisted', 'selected'] } }).limit(4);
    const script = [
      ['company', 'Hi! Your profile looks great. Are you available for a 30 minute call this week?'],
      ['student', 'Thank you! Yes, I am free on Thursday after 3 pm.'],
      ['company', 'Perfect, I have scheduled it and added a Meet link. See you then.']
    ];

    for (const app of chatApps) {
      for (let i = 0; i < script.length; i += 1) {
        const [role, body] = script[i];
        await Message.create({
          application: app._id,
          job: app.job,
          student: app.student,
          company: app.company,
          sender: role === 'company' ? app.company : app.student,
          senderRole: role,
          body,
          readByStudent: role === 'student' || i < script.length - 1,
          readByCompany: role === 'company' || i < script.length - 1,
          createdAt: daysAgo(5 - i)
        });
      }
    }
    console.log('Messages ready');
  }

  // ---------- notifications ----------
  if ((await Notification.countDocuments({})) === 0) {
    await Notification.create([
      {
        user: admin._id,
        type: 'approval',
        title: 'New companies awaiting approval',
        message: 'Zenith Labs and Pixel Forge registered and are waiting for verification.',
        link: '/admin.html#companies'
      },
      {
        user: students[0]._id,
        type: 'status',
        title: 'You have been shortlisted',
        message: 'Acme Technologies shortlisted you for Software Engineer Trainee.',
        link: '/student.html#applications'
      },
      {
        user: students[0]._id,
        type: 'interview',
        title: 'Interview scheduled',
        message: 'Your Google Meet interview is in 2 days. The join link is on your application.',
        link: '/student.html#applications'
      },
      {
        user: companies['Acme Technologies']._id,
        type: 'application',
        title: '12 new applications',
        message: 'Your Software Engineer Trainee posting received 12 applications this week.',
        link: '/company.html#jobs'
      }
    ]);
  }

  // ---------- activity ----------
  if ((await ActivityLog.countDocuments({})) === 0) {
    await ActivityLog.create([
      { actor: admin._id, actorRole: 'admin', action: 'company.approved', entity: 'company', entityId: companies['Acme Technologies']._id, description: 'Placement Cell approved Acme Technologies' },
      { actor: admin._id, actorRole: 'admin', action: 'company.approved', entity: 'company', entityId: companies['Nimbus Cloud']._id, description: 'Placement Cell approved Nimbus Cloud' },
      { actor: companies['Acme Technologies']._id, actorRole: 'company', action: 'job.created', entity: 'job', entityId: jobs[0]._id, description: 'Acme Technologies posted Software Engineer Trainee' },
      { actor: students[0]._id, actorRole: 'student', action: 'application.created', entity: 'application', description: `${students[0].name} applied to Software Engineer Trainee` },
      { actor: admin._id, actorRole: 'admin', action: 'company.rejected', entity: 'company', entityId: companies['Orbit Systems']._id, description: 'Placement Cell rejected Orbit Systems' },
      { actor: companies['Vertex Analytics']._id, actorRole: 'company', action: 'interview.scheduled', entity: 'application', description: 'Vertex Analytics scheduled a video interview' }
    ]);
  }

  const placed = await Application.countDocuments({ status: 'selected' });

  console.log('\nSeed complete.');
  console.log('--------------------------------------------------');
  console.log(`Students: ${students.length} · Companies: ${Object.keys(companies).length} · Jobs: ${jobs.length}`);
  console.log(`Applications: ${await Application.countDocuments({})} · Selections: ${placed}`);
  console.log('--------------------------------------------------');
  console.log('Admin    : admin@college.edu / Admin@12345');
  console.log('Student  : asad@college.edu / Student@123');
  console.log('Company  : hr@acmetech.com / Company@123 (approved)');
  console.log('Company  : hr@zenithlabs.com / Company@123 (pending)');
  console.log('--------------------------------------------------');

  await mongoose.connection.close();
  process.exit(0);
};

run().catch(async (err) => {
  console.error('Seed failed:', err.message);
  await mongoose.connection.close().catch(() => {});
  process.exit(1);
});
