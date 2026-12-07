const user = guard('student');

const NAV = [
  { key: 'dashboard', label: 'Dashboard', icon: 'grid', subtitle: 'Your placement snapshot' },
  { key: 'jobs', label: 'Browse jobs', icon: 'briefcase', subtitle: 'Open roles from verified companies' },
  { key: 'applications', label: 'My applications', icon: 'file', subtitle: 'Track every stage' },
  { key: 'wall', label: 'Placement wall', icon: 'chart', subtitle: 'Offers from your batch' },
  { key: 'profile', label: 'My profile', icon: 'user', subtitle: 'Academics and resume' }
];

const state = {
  page: 1,
  jobsLoaded: false,
  applications: [],
  profile: null
};

const loaders = {
  dashboard: loadDashboard,
  jobs: loadJobs,
  applications: loadApplications,
  wall: loadWall,
  profile: loadProfile
};

if (user) {
  Shell.mount({
    title: 'Student',
    subtitle: 'Placement Portal',
    nav: NAV,
    onNavigate: (key) => {
      if (loaders[key]) loaders[key]();
    }
  });
}

/* ------------------------------------------------------------------ */
/* dashboard                                                           */
/* ------------------------------------------------------------------ */
async function loadDashboard() {
  try {
    const { dashboard } = await api('/student/dashboard');
    const s = dashboard.stats;

    document.getElementById('kpiApplications').textContent = s.applications;
    document.getElementById('kpiShortlisted').textContent = s.shortlisted;
    document.getElementById('kpiSelected').textContent = s.selected;
    document.getElementById('kpiInterviews').textContent = s.interviews;
    document.getElementById('kpiOpenJobs').textContent = `${s.openJobs} open job(s) on the portal`;
    document.getElementById('kpiApplicationsFoot').textContent = `${s.rejected} rejected so far`;

    celebrateSelections(dashboard.recentApplications);
    renderRecentApplications(dashboard.recentApplications);
    renderCompleteness(dashboard.profileCompleteness);
    renderUpcomingInterviews(dashboard.upcomingInterviews);

    if (s.unreadNotifications) {
      Shell.refreshNotifications();
    }
  } catch (err) {
    toast(err.message, 'error');
  }
}

function renderRecentApplications(items) {
  const el = document.getElementById('recentApplications');
  if (!items || !items.length) {
    el.innerHTML = emptyState('No applications yet', 'Browse jobs and apply — eligibility is checked for you.');
    return;
  }
  el.innerHTML = `
    <div class="table-wrap">
      <table>
        <thead><tr><th>Role</th><th>Company</th><th>Status</th><th>Updated</th></tr></thead>
        <tbody>
          ${items
            .map(
              (a) => `
            <tr>
              <td><strong>${esc(a.job?.title || 'Job removed')}</strong><span class="sub">${
                a.job?.location ? esc(a.job.location) : '—'
              }${a.job?.package ? ` · ₹${a.job.package} LPA` : ''}</span></td>
              <td>${esc(a.company?.name || '—')}</td>
              <td>${statusBadge(a.status)}</td>
              <td class="small muted">${fmtRelative(a.updatedAt)}</td>
            </tr>`
            )
            .join('')}
        </tbody>
      </table>
    </div>`;
}

function renderCompleteness(info = { percent: 0, missing: [] }) {
  document.getElementById('completenessValue').textContent = `${info.percent}%`;
  document.getElementById('completenessBar').style.width = `${info.percent}%`;
  const el = document.getElementById('completenessMissing');
  const labels = {
    rollNumber: 'roll number',
    branch: 'branch',
    cgpa: 'CGPA',
    backlogs: 'backlogs',
    skills: 'skills',
    resumeUrl: 'resume',
    phone: 'phone'
  };
  if (!info.missing || !info.missing.length) {
    el.innerHTML = '<span class="chip good">Everything filled — you are ready to apply</span>';
    return;
  }
  el.innerHTML = info.missing.map((m) => `<span class="chip bad">missing ${esc(labels[m] || m)}</span>`).join('');
}

function renderUpcomingInterviews(items) {
  const el = document.getElementById('upcomingInterviews');
  if (!items || !items.length) {
    el.innerHTML = '<p class="small muted">No interviews scheduled yet. Shortlisted applications appear here.</p>';
    return;
  }
  el.innerHTML = `
    <div class="timeline">
      ${items
        .map((a) => {
          const iv = a.interview || {};
          return `
        <div class="tl-item">
          <div class="tl-title">${esc(a.job?.title || 'Role')} · ${esc(a.company?.name || '')}</div>
          <div class="tl-meta">
            ${esc(iv.mode === 'video' ? joinLabel(iv.meetingProvider).replace('Join ', '') : String(iv.mode || '').replace('_', ' '))}
            · ${fmtDateTime(a.interviewDate)}
            ${iv.meetingLink ? ` · <a href="${esc(iv.meetingLink)}" target="_blank" rel="noopener">join</a>` : ''}
          </div>
        </div>`;
        })
        .join('')}
    </div>`;
}

/* ------------------------------------------------------------------ */
/* jobs                                                                */
/* ------------------------------------------------------------------ */
async function loadJobs(page = 1) {
  state.page = page;
  const el = document.getElementById('jobList');
  const params = {
    q: document.getElementById('jobSearch').value.trim(),
    branch: document.getElementById('jobBranch').value,
    minPackage: document.getElementById('jobPackage').value,
    sort: document.getElementById('jobSort').value,
    onlyEligible: document.getElementById('onlyEligible').checked ? 'true' : '',
    page,
    limit: 8
  };

  el.innerHTML = Skeleton.table(3, 4);
  try {
    const data = await api(`/student/jobs${qs(params)}`);
    state.jobsLoaded = true;

    if (!data.jobs.length) {
      el.innerHTML = emptyState('No jobs match these filters', 'Try clearing the branch or package filter.');
      document.getElementById('jobPager').innerHTML = '';
      return;
    }

    el.innerHTML = data.jobs
      .map((job) => {
        const chips = [
          `<span class="chip">CGPA ≥ ${job.minCGPA || 0}</span>`,
          `<span class="chip">Backlogs ≤ ${job.maxBacklogs || 0}</span>`,
          `<span class="chip">${
            job.eligibleBranches?.length ? esc(job.eligibleBranches.join(', ')) : 'All branches'
          }</span>`,
          `<span class="chip">Apply by ${fmtDate(job.deadline)}</span>`
        ];

        const verdict = job.eligible
          ? '<span class="chip good">You are eligible</span>'
          : job.reasons.map((r) => `<span class="chip bad">${esc(r)}</span>`).join('');

        const a = job.assessment;
        let assessmentChip = '';
        let testButton = '';

        if (a) {
          if (a.attempt && a.attempt.passed) {
            assessmentChip = `<span class="chip good">Screening test cleared (${a.attempt.percentage}%)</span>`;
          } else if (a.attempt && a.attempt.status === 'in_progress') {
            assessmentChip = '<span class="chip brand">Screening test in progress</span>';
            testButton = `<button class="soft sm" data-test="${job._id}">Resume test</button>`;
          } else if (a.attempt) {
            assessmentChip = `<span class="chip bad">Screening test not cleared (${a.attempt.percentage}%)</span>`;
          } else {
            assessmentChip = `<span class="chip brand">Online screening test · ${a.questionCount} Q · ${a.durationMinutes} min · pass ${a.passMark}%</span>`;
            testButton = `<button class="soft sm" data-test="${job._id}">Take screening test</button>`;
          }
        }

        let action;
        if (job.alreadyApplied) {
          action = '<button class="ghost sm" disabled>Already applied</button>';
        } else if (job.eligible) {
          action = `<button class="sm" data-apply="${job._id}">Apply now</button>`;
        } else {
          action = '<button class="ghost sm" disabled>Not eligible</button>';
        }

        return `
          <article class="job">
            <div class="job-top">
              <div>
                <h3>${esc(job.title)}</h3>
                <div class="meta">
                  ${esc(job.company?.name || 'Company')} · ${esc(job.location || 'Location not set')} · ${esc(
          job.jobType || ''
        )}
                </div>
              </div>
              <div style="text-align:right;">
                <div class="pkg">${job.package ? `₹${job.package} LPA` : '—'}</div>
                <div class="small muted">${job.openings || 1} opening(s)</div>
              </div>
            </div>
            ${job.description ? `<p class="small muted" style="margin-top:8px;">${esc(job.description)}</p>` : ''}
            <div class="rules">${chips.join('')}${assessmentChip}${verdict}</div>
            <div class="foot">
              ${action}
              ${testButton}
              <button class="ghost sm" data-detail="${job._id}">Details</button>
              <span class="small muted">Posted ${fmtRelative(job.createdAt)}</span>
            </div>
          </article>`;
      })
      .join('');

    el.querySelectorAll('[data-apply]').forEach((btn) => {
      btn.onclick = () => applyToJob(btn.dataset.apply, btn);
    });
    el.querySelectorAll('[data-detail]').forEach((btn) => {
      btn.onclick = () => showJobDetail(btn.dataset.detail);
    });
    el.querySelectorAll('[data-test]').forEach((btn) => {
      btn.onclick = () => openAssessment(btn.dataset.test);
    });

    document.getElementById('jobPager').innerHTML = Shell.pager(data, (p) => loadJobs(p), 'jobPager');
  } catch (err) {
    el.innerHTML = `<div class="empty">${esc(err.message)}</div>`;
  }
}

async function applyToJob(jobId, btn) {
  btn.disabled = true;
  btn.textContent = 'Applying…';
  try {
    await api(`/student/jobs/${jobId}/apply`, { method: 'POST' });
    toast('Application submitted', 'ok');
    btn.textContent = 'Applied';
    loadJobs(state.page);
  } catch (err) {
    toast(err.message, 'error');
    btn.disabled = false;
    btn.textContent = 'Apply now';
  }
}

async function showJobDetail(jobId) {
  try {
    const { job, eligibility, alreadyApplied } = await api(`/student/jobs/${jobId}`);
    const c = job.company || {};
    const p = c.companyProfile || {};
    Shell.openModal(
      job.title,
      `
      <div class="flex between" style="margin-bottom:12px;">
        <div>
          <strong>${esc(c.name || 'Company')}</strong>
          <div class="small muted">${esc(p.industry || '')}${p.location ? ` · ${esc(p.location)}` : ''}</div>
        </div>
        <div class="pkg">${job.package ? `₹${job.package} LPA` : '—'}</div>
      </div>
      <p class="small" style="color:var(--ink-2);">${esc(job.description || 'No description provided.')}</p>
      <div class="divider"></div>
      <div class="grid g-3" style="gap:10px;">
        <div><div class="small muted">Minimum CGPA</div><strong>${job.minCGPA || 0}</strong></div>
        <div><div class="small muted">Max backlogs</div><strong>${job.maxBacklogs || 0}</strong></div>
        <div><div class="small muted">Deadline</div><strong>${fmtDate(job.deadline)}</strong></div>
      </div>
      <div class="divider"></div>
      <div class="flex flex-wrap">
        ${
          eligibility.eligible
            ? '<span class="chip good">You meet all criteria</span>'
            : eligibility.reasons.map((r) => `<span class="chip bad">${esc(r)}</span>`).join('')
        }
      </div>
      <div style="margin-top:14px;">
        ${
          alreadyApplied
            ? '<button class="ghost" disabled>Already applied</button>'
            : eligibility.eligible
            ? `<button data-apply="${job._id}">Apply now</button>`
            : '<button disabled>Not eligible</button>'
        }
      </div>`
    );

    const applyBtn = document.querySelector('#modalBody [data-apply]');
    if (applyBtn) {
      applyBtn.onclick = async () => {
        applyBtn.disabled = true;
        try {
          await api(`/student/jobs/${job._id}/apply`, { method: 'POST' });
          toast('Application submitted', 'ok');
          Shell.closeModal();
          loadJobs(state.page);
        } catch (err) {
          toast(err.message, 'error');
          applyBtn.disabled = false;
        }
      };
    }
  } catch (err) {
    toast(err.message, 'error');
  }
}

/* ------------------------------------------------------------------ */
/* applications                                                        */
/* ------------------------------------------------------------------ */
async function loadApplications() {
  const el = document.getElementById('applicationList');
  const status = document.getElementById('appFilter').value;
  el.innerHTML = Skeleton.table(4, 5);
  try {
    const { applications } = await api(`/student/applications${qs({ status })}`);
    state.applications = applications;

    if (!applications.length) {
      el.innerHTML = emptyState('No applications in this view', 'Apply to a job to see it here.');
      return;
    }

    el.innerHTML = `
      <div class="table-wrap">
        <table>
          <thead>
            <tr><th>Role</th><th>Company</th><th>Status</th><th>Interview</th><th>Applied</th><th class="num">Actions</th></tr>
          </thead>
          <tbody>
            ${applications
              .map(
                (a) => `
              <tr>
                <td><strong>${esc(a.job?.title || 'Job removed')}</strong><span class="sub">${
                  a.job?.location ? esc(a.job.location) : '—'
                }${a.job?.package ? ` · ₹${a.job.package} LPA` : ''}</span></td>
                <td>${esc(a.company?.name || '—')}</td>
                <td>${statusBadge(a.status)}</td>
                <td class="small">${interviewCell(a)}</td>
                <td class="small muted">${fmtDate(a.createdAt)}</td>
                <td class="num">
                  <div class="btn-row" style="justify-content:flex-end;">
                    <button class="ghost xs" data-chat="${a._id}">Message</button>
                    <button class="ghost xs" data-timeline="${a._id}">Timeline</button>
                    ${
                      a.status === 'applied'
                        ? `<button class="ghost xs" data-withdraw="${a._id}">Withdraw</button>`
                        : ''
                    }
                  </div>
                </td>
              </tr>`
              )
              .join('')}
          </tbody>
        </table>
      </div>`;

    el.querySelectorAll('[data-timeline]').forEach((btn) => {
      btn.onclick = () => showTimeline(btn.dataset.timeline);
    });
    el.querySelectorAll('[data-chat]').forEach((btn) => {
      btn.onclick = () => Chat.open(btn.dataset.chat);
    });
    el.querySelectorAll('[data-withdraw]').forEach((btn) => {
      btn.onclick = async () => {
        const ok = await confirmDialog({
          title: 'Withdraw application?',
          message: 'The company will no longer see this application. You can apply again only if the job is still open.',
          confirmText: 'Withdraw',
          danger: true
        });
        if (!ok) return;
        try {
          await api(`/student/applications/${btn.dataset.withdraw}`, { method: 'DELETE' });
          toast('Application withdrawn', 'ok');
          loadApplications();
        } catch (err) {
          toast(err.message, 'error');
        }
      };
    });
  } catch (err) {
    el.innerHTML = `<div class="empty">${esc(err.message)}</div>`;
  }
}

function showTimeline(id) {
  const app = state.applications.find((a) => a._id === id);
  if (!app) return;
  const history = (app.statusHistory || []).length
    ? app.statusHistory
    : [{ status: app.status, at: app.createdAt }];

  Shell.openModal(
    `Application · ${app.job?.title || 'Role'}`,
    `
    <div class="flex between" style="margin-bottom:14px;">
      <div>
        <strong>${esc(app.company?.name || '')}</strong>
        <div class="small muted">Applied ${fmtDate(app.createdAt)}</div>
      </div>
      ${statusBadge(app.status)}
    </div>
    <div class="timeline">
      ${history
        .map(
          (h) => `
        <div class="tl-item">
          <div class="tl-title">${esc(String(h.status).toUpperCase())}</div>
          <div class="tl-meta">${fmtDateTime(h.at)}</div>
        </div>`
        )
        .join('')}
    </div>
    ${app.interviewDate ? `<div class="banner info" style="margin-top:12px;">Interview scheduled: ${fmtDateTime(app.interviewDate)}</div>` : ''}
    ${app.note ? `<div class="banner" style="margin-top:10px;">Note from company: ${esc(app.note)}</div>` : ''}
    `
  );
}

/* ------------------------------------------------------------------ */
/* profile                                                             */
/* ------------------------------------------------------------------ */
async function loadProfile() {
  try {
    const data = await api('/student/profile');
    state.profile = data.profile;
    const p = data.profile || {};

    document.getElementById('pRoll').value = p.rollNumber || '';
    document.getElementById('pBranch').value = p.branch || '';
    document.getElementById('pCgpa').value = p.cgpa ?? '';
    document.getElementById('pBacklogs').value = p.backlogs ?? '';
    document.getElementById('pYear').value = p.graduationYear || '';
    document.getElementById('pPhone').value = p.phone || '';
    document.getElementById('pSkills').value = (p.skills || []).join(', ');
    renderResume(p.resumeUrl);
    renderCompleteness(data.completeness);
  } catch (err) {
    toast(err.message, 'error');
  }
}

function renderResume(url) {
  const el = document.getElementById('resumeStatus');
  if (url) {
    el.className = 'banner ok';
    el.innerHTML = `Resume on file — <a href="${esc(fileUrl(url))}" target="_blank" rel="noopener">open PDF</a>`;
  } else {
    el.className = 'banner warn';
    el.textContent = 'No resume uploaded yet — you cannot apply until you upload one.';
  }
}

document.getElementById('profileForm').onsubmit = async (e) => {
  e.preventDefault();
  try {
    const data = await api('/student/profile', {
      method: 'PUT',
      body: {
        rollNumber: document.getElementById('pRoll').value.trim(),
        branch: document.getElementById('pBranch').value,
        cgpa: document.getElementById('pCgpa').value || 0,
        backlogs: document.getElementById('pBacklogs').value || 0,
        graduationYear: document.getElementById('pYear').value || null,
        phone: document.getElementById('pPhone').value.trim(),
        skills: document.getElementById('pSkills').value
      }
    });
    toast('Profile saved', 'ok');
    const me = Auth.user();
    me.studentProfile = data.profile;
    Auth.updateUser(me);
    renderCompleteness(data.completeness);
    state.jobsLoaded = false;
  } catch (err) {
    toast(err.message, 'error');
  }
};

document.getElementById('resumeForm').onsubmit = async (e) => {
  e.preventDefault();
  const file = document.getElementById('resumeFile').files[0];
  if (!file) return;
  const form = new FormData();
  form.append('resume', file);
  try {
    const data = await api('/student/resume', { method: 'POST', body: form, isForm: true });
    toast('Resume uploaded', 'ok');
    renderResume(data.resumeUrl);
    renderCompleteness(data.completeness);
    const me = Auth.user();
    me.studentProfile = { ...(me.studentProfile || {}), resumeUrl: data.resumeUrl };
    Auth.updateUser(me);
    state.jobsLoaded = false;
  } catch (err) {
    toast(err.message, 'error');
  }
};

/* ------------------------------------------------------------------ */
/* wiring                                                              */
/* ------------------------------------------------------------------ */
document.getElementById('jobSearch').addEventListener('input', debounce(() => loadJobs(1)));
document.getElementById('jobBranch').onchange = () => loadJobs(1);
document.getElementById('jobPackage').onchange = () => loadJobs(1);
document.getElementById('jobSort').onchange = () => loadJobs(1);
document.getElementById('onlyEligible').onchange = () => loadJobs(1);
document.getElementById('appFilter').onchange = () => loadApplications();

document.querySelectorAll('[data-goto]').forEach((btn) => {
  btn.onclick = () => Shell.navigate(btn.dataset.goto);
});

/* ------------------------------------------------------------------ */
/* interviews                                                          */
/* ------------------------------------------------------------------ */
const JOIN_LABEL = {
  google_meet: 'Join Google Meet',
  zoom: 'Join Zoom meeting',
  jitsi: 'Join video call',
  custom: 'Join meeting'
};

function joinLabel(provider) {
  return JOIN_LABEL[provider] || 'Join video call';
}

function interviewCell(app) {
  const iv = app.interview || {};
  if (!iv.scheduledAt) return '—';
  const modeLabel =
    iv.mode === 'video' ? joinLabel(iv.meetingProvider).replace('Join ', '') : String(iv.mode || '').replace('_', ' ');
  return `
    <strong>${fmtDateTime(iv.scheduledAt)}</strong>
    <div class="sub">${esc(modeLabel)} · ${iv.durationMinutes || 30} min</div>
    ${
      iv.meetingLink
        ? `<a class="chip brand" href="${esc(iv.meetingLink)}" target="_blank" rel="noopener" style="margin-top:4px;">${esc(
            joinLabel(iv.meetingProvider)
          )}</a>`
        : iv.location
        ? `<div class="sub">${esc(iv.location)}</div>`
        : ''
    }
    ${iv.meetingPasscode ? `<div class="sub">passcode ${esc(iv.meetingPasscode)}</div>` : ''}`;
}

/* ------------------------------------------------------------------ */
/* online screening test                                               */
/* ------------------------------------------------------------------ */
let assessmentTimer = null;

async function openAssessment(jobId) {
  try {
    const data = await api(`/student/jobs/${jobId}/assessment`);
    if (!data.assessment) {
      return toast('No screening test is attached to this job', 'error');
    }

    if (data.attempt && data.attempt.status !== 'in_progress') {
      return showAssessmentResult(data.assessment, data.attempt);
    }

    // start (or resume) the attempt
    const started = await api(`/student/assessments/${data.assessment.assessmentId}/start`, { method: 'POST' });
    renderAssessment(started.assessment, started.attempt, jobId);
  } catch (err) {
    toast(err.message, 'error');
  }
}

function renderAssessment(assessment, attempt, jobId) {
  const questions = assessment.questions || [];

  Shell.openModal(
    assessment.title,
    `
    <div class="banner info" style="margin-bottom:12px;">
      ${esc(assessment.instructions || 'Answer all questions before the timer runs out.')}
      <div class="flex between" style="margin-top:8px;">
        <span>${questions.length} question(s) · pass mark ${assessment.passMark}%</span>
        <strong id="assessmentTimer">--:--</strong>
      </div>
    </div>
    <div id="assessmentQuestions">
      ${questions
        .map(
          (q, qi) => `
        <div class="card" style="padding:12px; margin-bottom:10px;">
          <div class="small muted" style="margin-bottom:6px;">Question ${qi + 1} · ${q.marks} mark(s)</div>
          <strong style="display:block; margin-bottom:8px;">${esc(q.text)}</strong>
          ${q.options
            .map(
              (opt, oi) => `
            <label class="check" style="display:flex; margin-bottom:6px;">
              <input type="radio" name="q-${qi}" value="${oi}" data-q="${qi}" data-o="${oi}" />
              <span>${esc(opt)}</span>
            </label>`
            )
            .join('')}
        </div>`
        )
        .join('')}
    </div>
    <div class="flex" style="margin-top:10px;">
      <button id="submitAssessment">Submit test</button>
      <button class="ghost" id="abandonAssessment">Close</button>
    </div>`
  );

  startTimer(attempt.expiresAt, jobId);
  document.getElementById('abandonAssessment').onclick = () => {
    stopTimer();
    Shell.closeModal();
  };
  document.getElementById('submitAssessment').onclick = () => submitAssessment(assessment, questions, jobId);
}

function startTimer(expiresAt, jobId) {
  stopTimer();
  const end = new Date(expiresAt).getTime();

  const tick = () => {
    const el = document.getElementById('assessmentTimer');
    if (!el) return stopTimer();
    const left = Math.max(0, end - Date.now());
    const mins = Math.floor(left / 60000);
    const secs = Math.floor((left % 60000) / 1000);
    el.textContent = `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
    el.style.color = left < 60000 ? '#d92d20' : '';
    if (left <= 0) {
      stopTimer();
      const btn = document.getElementById('submitAssessment');
      if (btn) {
        toast('Time is up — submitting your answers', 'error');
        btn.click();
      }
    }
  };

  tick();
  assessmentTimer = setInterval(tick, 1000);
}

function stopTimer() {
  if (assessmentTimer) clearInterval(assessmentTimer);
  assessmentTimer = null;
}

async function submitAssessment(assessment, questions, jobId) {
  const answers = questions.map((_, qi) => {
    const picked = document.querySelector(`[data-q="${qi}"]:checked`);
    return { questionIndex: qi, selectedIndex: picked ? Number(picked.value) : null };
  });

  const answered = answers.filter((a) => a.selectedIndex !== null).length;
  if (answered < questions.length) {
    const ok = await confirmDialog({
      title: 'Submit with unanswered questions?',
      message: `${questions.length - answered} question(s) are still blank. Blank answers score zero and you cannot retake this test.`,
      confirmText: 'Submit anyway'
    });
    if (!ok) return;
  }

  const btn = document.getElementById('submitAssessment');
  if (btn) {
    btn.disabled = true;
    btn.textContent = 'Submitting…';
  }

  try {
    const res = await api(`/student/assessments/${assessment.assessmentId}/submit`, {
      method: 'POST',
      body: { answers }
    });
    stopTimer();
    showAssessmentResult(assessment, { ...res.result, status: res.result.status });
    loadJobs(state.page);
    loadDashboard();
  } catch (err) {
    toast(err.message, 'error');
    if (btn) {
      btn.disabled = false;
      btn.textContent = 'Submit test';
    }
  }
}

function showAssessmentResult(assessment, attempt) {
  const passed = Boolean(attempt.passed);
  Shell.openModal(
    `${assessment.title} · Result`,
    `
    <div class="banner ${passed ? 'ok' : 'bad'}" style="margin-bottom:14px;">
      <strong>${passed ? 'You cleared the screening test' : 'You did not clear the screening test'}</strong>
      <div style="margin-top:6px;">
        Score: <strong>${attempt.score}/${attempt.totalMarks}</strong> (${attempt.percentage}%) · pass mark ${assessment.passMark}%
      </div>
    </div>
    <p class="small muted">
      ${
        passed
          ? 'The Apply button for this job is now unlocked.'
          : 'This screening test allows one attempt. You can apply to other jobs that do not require it.'
      }
    </p>
    <div class="flex" style="margin-top:12px;">
      <button id="closeResult">Close</button>
    </div>`
  );
  document.getElementById('closeResult').onclick = () => Shell.closeModal();
}

/* ------------------------------------------------------------------ */
/* placement wall                                                      */
/* ------------------------------------------------------------------ */
const AVATAR_SEEDS = [];

function loadWall() {
  const grid = document.getElementById('wallGrid');
  grid.innerHTML = Skeleton.cards(3);
  api('/student/wall')
    .then(({ wall }) => {
      const rows = wall.placements || [];

      const banner = wall.placement
        ? `<div class="banner ok" style="margin-bottom:12px;">
            You are placed at <strong>${esc(wall.placement.company || '')}</strong> as
            <strong>${esc(wall.placement.role || '')}</strong>${
            wall.placement.package ? ` · ₹${wall.placement.package} LPA` : ''
          }.
          </div>`
        : '';

      grid.innerHTML =
        banner +
        (rows.length
          ? `<div class="wall" style="grid-template-columns:repeat(auto-fill, minmax(260px, 1fr));">
              ${rows
                .map(
                  (p, i) => `
                <div class="wcard" style="animation-delay:${i * 40}ms;">
                  <span class="av" style="${Fx.avatarStyle(p.student || 'x')}">${esc(
                    (p.student || 'S').slice(0, 1)
                  )}</span>
                  <div style="min-width:0;">
                    <b>${esc(p.student)}</b>
                    <span>${esc(p.branch)} · ${esc(p.company)}</span>
                    <span>${esc(p.role)}</span>
                  </div>
                  ${p.package ? `<span class="pkg">₹${p.package}L</span>` : ''}
                </div>`
                )
                .join('')}
            </div>`
          : emptyState('No offers yet', 'The wall fills up as your batch gets placed.'));

      document.getElementById('wallBranches').innerHTML = Chart.bars({
        items: (wall.branches || []).map((b) => ({ label: b.branch, value: b.placed })),
        color: Chart.COLORS.ok
      });

      document.getElementById('wallLeaderboard').innerHTML = (wall.leaderboard || []).length
        ? `<div class="timeline">
            ${wall.leaderboard
              .map(
                (l) => `
              <div class="tl-item">
                <div class="tl-title">
                  ${l.isMe ? '<strong>You</strong>' : esc(l.name)}
                  ${l.branch ? `<span class="small muted">· ${esc(l.branch)}</span>` : ''}
                </div>
                <div class="tl-meta">${l.offers} offer(s)</div>
              </div>`
              )
              .join('')}
          </div>`
        : '<p class="small muted">No offers yet.</p>';

      if (wall.myOffers) {
        toast(`You have ${wall.myOffers} offer(s) — nice work!`, 'ok');
      }
    })
    .catch((err) => {
      grid.innerHTML = `<div class="empty">${esc(err.message)}</div>`;
    });
}

/* ------------------------------------------------------------------ */
/* celebration                                                         */
/* ------------------------------------------------------------------ */
function celebrateSelections(applications = []) {
  const key = 'pp_seen_selections';
  let seen = [];
  try {
    seen = JSON.parse(localStorage.getItem(key) || '[]');
  } catch (e) {
    seen = [];
  }

  const fresh = applications.filter((a) => a.status === 'selected' && !seen.includes(a._id));
  if (fresh.length) {
    Fx.confetti({ count: 110 });
    toast('You have an offer — check your applications', 'ok');
    localStorage.setItem(key, JSON.stringify([...seen, ...fresh.map((a) => a._id)]));
  }
}
