const user = guard('company');
const approved = Boolean(user && user.approvalStatus === 'approved');

const NAV = [
  { key: 'dashboard', label: 'Dashboard', icon: 'grid', subtitle: 'Hiring snapshot' },
  { key: 'post', label: 'Post a job', icon: 'plus', subtitle: 'Publish a new opening' },
  { key: 'jobs', label: 'Jobs & applicants', icon: 'briefcase', subtitle: 'Manage your pipeline' },
  { key: 'assessments', label: 'Screening & interviews', icon: 'file', subtitle: 'Online tests and interview slots' }
];

const state = {
  page: 1,
  jobs: [],
  applicants: [],
  currentJob: null,
  assessmentJobs: [],
  editing: null
};

const loaders = {
  dashboard: loadDashboard,
  post: () => {},
  jobs: () => loadJobs(state.page),
  assessments: loadAssessments
};

if (user) {
  Shell.mount({
    title: 'Company',
    subtitle: 'Placement Portal',
    nav: NAV,
    onNavigate: (key) => {
      if (loaders[key]) loaders[key]();
    }
  });
  renderApproval();
}

/* ------------------------------------------------------------------ */
/* approval state                                                      */
/* ------------------------------------------------------------------ */
function renderApproval() {
  const el = document.getElementById('approvalBanner');
  if (approved) {
    el.innerHTML = '';
    return;
  }
  el.innerHTML = `
    <div class="banner warn" style="margin-bottom:16px;">
      <strong>Account ${esc(user.approvalStatus)}.</strong>
      The placement cell must approve your company before you can post jobs, run screening
      tests or schedule interviews. You can still sign in and update your details.
    </div>`;
  document.querySelectorAll('#jobForm input, #jobForm select, #jobForm textarea, #jobForm button').forEach((n) => {
    n.disabled = true;
  });
}

/* ------------------------------------------------------------------ */
/* dashboard                                                           */
/* ------------------------------------------------------------------ */
async function loadDashboard() {
  try {
    const { dashboard } = await api('/company/dashboard');
    const s = dashboard.stats;

    document.getElementById('kpiJobs').textContent = s.openJobs;
    document.getElementById('kpiJobsFoot').textContent = `${s.jobs} total · ${s.expiredJobs} past deadline`;
    document.getElementById('kpiApps').textContent = s.applications;
    document.getElementById('kpiShort').textContent = s.shortlisted;
    document.getElementById('kpiSelected').textContent = s.selected;
    document.getElementById('kpiConversion').textContent = `${dashboard.funnel.conversionRate}% conversion`;

    renderFunnel(dashboard.funnel);
    renderInterviews(dashboard.upcomingInterviews);
    renderRecentApplicants(dashboard.recentApplicants);
    renderTopJobs(dashboard.topJobs);
  } catch (err) {
    toast(err.message, 'error');
  }
}

function renderFunnel(funnel) {
  const el = document.getElementById('funnelChart');
  const b = funnel.byStatus;
  el.innerHTML = `
    ${Chart.bars({
      items: [
        { label: 'Applied', value: b.applied },
        { label: 'Shortlisted', value: b.shortlisted },
        { label: 'Selected', value: b.selected },
        { label: 'Rejected', value: b.rejected }
      ],
      color: Chart.COLORS.brand
    })}
    <div class="divider"></div>
    <div class="flex between">
      <span class="small muted">Total applications</span><strong>${funnel.total}</strong>
    </div>
    <div class="flex between" style="margin-top:6px;">
      <span class="small muted">Offer conversion</span><strong>${funnel.conversionRate}%</strong>
    </div>`;
}

function renderInterviews(items) {
  const el = document.getElementById('upcomingInterviews');
  if (!items || !items.length) {
    el.innerHTML = '<p class="small muted">No interviews scheduled. Book a video call from an applicant row.</p>';
    return;
  }
  el.innerHTML = `
    <div class="timeline">
      ${items
        .map((a) => {
          const iv = a.interview || {};
          return `
        <div class="tl-item">
          <div class="tl-title">${esc(a.student?.name || 'Candidate')} · ${esc(a.job?.title || '')}</div>
          <div class="tl-meta">${[
            esc(iv.mode === 'video' ? providerLabel(iv.meetingProvider) : String(iv.mode || '').replace('_', ' ')),
            esc(fmtDateTime(a.interviewDate)),
            iv.meetingLink ? `<a href="${esc(iv.meetingLink)}" target="_blank" rel="noopener">open meeting</a>` : ''
          ]
            .filter(Boolean)
            .join(' · ')}</div>
        </div>`;
        })
        .join('')}
    </div>`;
}

function renderRecentApplicants(items) {
  const el = document.getElementById('recentApplicants');
  if (!items || !items.length) {
    el.innerHTML = emptyState('No applications yet', 'Once your job goes live, applicants appear here.');
    return;
  }
  el.innerHTML = `
    <div class="table-wrap">
      <table>
        <thead><tr><th>Candidate</th><th>Role</th><th>CGPA</th><th>Status</th></tr></thead>
        <tbody>
          ${items
            .map((a) => {
              const p = a.student?.studentProfile || {};
              return `
              <tr>
                <td><strong>${esc(a.student?.name || '—')}</strong><span class="sub">${esc(
                p.branch || ''
              )} · ${esc(p.rollNumber || '')}</span></td>
                <td class="small">${esc(a.job?.title || '—')}</td>
                <td>${p.cgpa ?? '—'}</td>
                <td>${statusBadge(a.status)}</td>
              </tr>`;
            })
            .join('')}
        </tbody>
      </table>
    </div>`;
}

function renderTopJobs(items) {
  const el = document.getElementById('topJobs');
  if (!items || !items.length) {
    el.innerHTML = '<p class="small muted">No jobs posted yet.</p>';
    return;
  }
  el.innerHTML = Chart.bars({
    items: items.map((j) => ({ label: j.title, value: j.applicants })),
    color: Chart.COLORS.brand2
  });
}

/* ------------------------------------------------------------------ */
/* post a job                                                          */
/* ------------------------------------------------------------------ */
document.getElementById('jobForm').onsubmit = async (e) => {
  e.preventDefault();
  const branches = Array.from(document.querySelectorAll('#branchBoxes input:checked')).map((i) => i.value);
  const payload = {
    title: document.getElementById('jTitle').value.trim(),
    jobType: document.getElementById('jType').value,
    location: document.getElementById('jLocation').value.trim(),
    package: document.getElementById('jPackage').value || 0,
    openings: document.getElementById('jOpenings').value || 1,
    minCGPA: document.getElementById('jMinCgpa').value || 0,
    maxBacklogs: document.getElementById('jMaxBacklogs').value || 0,
    deadline: document.getElementById('jDeadline').value,
    eligibleBranches: branches,
    description: document.getElementById('jDescription').value.trim()
  };

  const btn = e.target.querySelector('button[type="submit"]');
  btn.disabled = true;
  btn.textContent = 'Publishing…';
  try {
    await api('/company/jobs', { method: 'POST', body: payload });
    toast('Job published', 'ok');
    e.target.reset();
    Shell.navigate('jobs');
  } catch (err) {
    toast(err.message, 'error');
  } finally {
    btn.disabled = false;
    btn.textContent = 'Publish job';
  }
};

/* ------------------------------------------------------------------ */
/* jobs list                                                           */
/* ------------------------------------------------------------------ */
async function loadJobs(page = 1) {
  state.page = page;
  const el = document.getElementById('jobTable');
  const status = document.getElementById('jobStatusFilter').value;
  el.innerHTML = Skeleton.table(4, 6);

  try {
    const data = await api(`/company/jobs${qs({ status, page, limit: 10 })}`);
    state.jobs = data.jobs;

    if (!data.jobs.length) {
      el.innerHTML = emptyState('No job postings yet', 'Use “Post a job” to publish your first opening.');
      document.getElementById('jobPager').innerHTML = '';
      return;
    }

    el.innerHTML = `
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Role</th><th>Eligibility</th><th>Deadline</th>
              <th class="num">Applicants</th><th class="num">Shortlisted</th><th class="num">Selected</th>
              <th>Status</th><th class="num">Actions</th>
            </tr>
          </thead>
          <tbody>
            ${data.jobs
              .map(
                (j) => `
              <tr>
                <td><strong>${esc(j.title)}</strong><span class="sub">${esc(j.location || '—')} · ₹${
                  j.package || 0
                } LPA · ${esc(j.jobType || '')}</span></td>
                <td class="small">CGPA ≥ ${j.minCGPA || 0}<br />Backlogs ≤ ${j.maxBacklogs || 0}<br />${
                  j.eligibleBranches?.length ? esc(j.eligibleBranches.join(', ')) : 'All branches'
                }</td>
                <td class="small">${fmtDate(j.deadline)}</td>
                <td class="num">${j.applicants}</td>
                <td class="num">${j.shortlisted}</td>
                <td class="num">${j.selected}</td>
                <td>${statusBadge(j.status)}${
                  j.assessmentRequired ? '<span class="chip brand" style="margin-top:4px;">Test required</span>' : ''
                }</td>
                <td class="num">
                  <div class="btn-row" style="justify-content:flex-end;">
                    <button class="sm" data-applicants="${j._id}">Applicants</button>
                    ${
                      j.status === 'open'
                        ? `<button class="ghost xs" data-remove="${j._id}">Remove</button>`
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

    el.querySelectorAll('[data-applicants]').forEach((btn) => {
      btn.onclick = () => openApplicants(btn.dataset.applicants);
    });
    el.querySelectorAll('[data-remove]').forEach((btn) => {
      btn.onclick = async () => {
        const ok = await confirmDialog({
          title: 'Remove this job?',
          message: 'Students will no longer see this posting. Existing applications are kept for your records.',
          confirmText: 'Remove job',
          danger: true
        });
        if (!ok) return;
        try {
          await api(`/company/jobs/${btn.dataset.remove}`, { method: 'DELETE' });
          toast('Job removed', 'ok');
          loadJobs(state.page);
        } catch (err) {
          toast(err.message, 'error');
        }
      };
    });

    document.getElementById('jobPager').innerHTML = Shell.pager(data, (p) => loadJobs(p), 'jobPager');
  } catch (err) {
    el.innerHTML = `<div class="empty">${esc(err.message)}</div>`;
  }
}

document.getElementById('jobStatusFilter').onchange = () => loadJobs(1);

/* ------------------------------------------------------------------ */
/* applicants modal                                                    */
/* ------------------------------------------------------------------ */
async function openApplicants(jobId) {
  try {
    const data = await api(`/company/jobs/${jobId}/applicants`);
    state.applicants = data.applications;
    state.currentJob = data.job;

    Shell.openModal(
      `Applicants · ${data.job.title}`,
      `
      <div class="flex between" style="margin-bottom:12px;">
        <div class="small muted">${data.count} application(s) · ${data.job.location || ''}</div>
        <div class="flex" style="gap:6px;">
          <select id="bulkStatus" style="width:auto;">
            <option value="">Bulk change…</option>
            <option value="shortlisted">Shortlist</option>
            <option value="selected">Select</option>
            <option value="rejected">Reject</option>
            <option value="applied">Reset to applied</option>
          </select>
          <button class="soft sm" id="bulkApply">Apply to selected</button>
        </div>
      </div>
      <div id="applicantRows">${renderApplicantTable(data.applications)}</div>`
    );

    wireApplicantRows();
  } catch (err) {
    toast(err.message, 'error');
  }
}

function renderApplicantTable(applications) {
  if (!applications.length) return emptyState('No applications yet');
  return `
    <div class="table-wrap">
      <table>
        <thead>
          <tr>
            <th><input type="checkbox" id="checkAll" /></th>
            <th>Candidate</th><th>Academics</th><th>Resume</th>
            <th>Status</th><th>Interview</th><th class="num"></th>
          </tr>
        </thead>
        <tbody>
          ${applications
            .map((a) => {
              const p = a.student?.studentProfile || {};
              const iv = a.interview || {};
              const interviewCell =
                iv.status === 'scheduled' && iv.scheduledAt
                  ? `<div class="small"><strong>${esc(
                      iv.mode === 'video' ? providerLabel(iv.meetingProvider) : String(iv.mode || '').replace('_', ' ')
                    )}</strong> · ${fmtDateTime(iv.scheduledAt)}</div>
                     ${
                       iv.meetingLink
                         ? `<a class="small" href="${esc(iv.meetingLink)}" target="_blank" rel="noopener">open meeting</a>`
                         : `<span class="small muted">${esc(iv.location || '')}</span>`
                     }
                     ${iv.meetingPasscode ? `<div class="sub">passcode ${esc(iv.meetingPasscode)}</div>` : ''}`
                  : '<span class="small muted">not scheduled</span>';

              return `
              <tr>
                <td><input type="checkbox" data-check="${a._id}" /></td>
                <td><strong>${esc(a.student?.name || '—')}</strong><span class="sub">${esc(
                a.student?.email || ''
              )}</span></td>
                <td class="small">${esc(p.rollNumber || '—')} · ${esc(p.branch || '—')}<br />CGPA ${
                p.cgpa ?? '—'
              } · Backlogs ${p.backlogs ?? 0}</td>
                <td>${
                  p.resumeUrl
                    ? `<a href="${esc(fileUrl(p.resumeUrl))}" target="_blank" rel="noopener">PDF</a>`
                    : '<span class="small muted">—</span>'
                }</td>
                <td>
                  <select data-status="${a._id}" style="min-width:120px;">
                    ${['applied', 'shortlisted', 'selected', 'rejected']
                      .map((s) => `<option value="${s}" ${a.status === s ? 'selected' : ''}>${s}</option>`)
                      .join('')}
                  </select>
                </td>
                <td>${interviewCell}</td>
                <td class="num">
                  <div class="btn-row" style="justify-content:flex-end;">
                    <button class="sm" data-save="${a._id}">Save</button>
                    <button class="ghost xs" data-interview="${a._id}">${
                iv.status === 'scheduled' ? 'Reschedule' : 'Schedule'
              }</button>
                    <button class="ghost xs" data-chat="${a._id}">Message</button>
                  </div>
                </td>
              </tr>`;
            })
            .join('')}
        </tbody>
      </table>
    </div>`;
}

function wireApplicantRows() {
  const body = document.getElementById('modalBody');
  if (!body) return;

  const checkAll = body.querySelector('#checkAll');
  if (checkAll) {
    checkAll.onchange = () => {
      body.querySelectorAll('[data-check]').forEach((c) => {
        c.checked = checkAll.checked;
      });
    };
  }

  body.querySelectorAll('[data-save]').forEach((btn) => {
    btn.onclick = async () => {
      const id = btn.dataset.save;
      const status = body.querySelector(`[data-status="${id}"]`).value;
      btn.disabled = true;
      try {
        await api(`/company/applications/${id}`, { method: 'PATCH', body: { status } });
        toast('Applicant updated', 'ok');
        loadDashboard();
      } catch (err) {
        toast(err.message, 'error');
      } finally {
        btn.disabled = false;
      }
    };
  });

  body.querySelectorAll('[data-interview]').forEach((btn) => {
    btn.onclick = () => openInterviewForm(btn.dataset.interview);
  });

  body.querySelectorAll('[data-chat]').forEach((btn) => {
    btn.onclick = () => Chat.open(btn.dataset.chat);
  });

  const bulkBtn = body.querySelector('#bulkApply');
  if (bulkBtn) {
    bulkBtn.onclick = async () => {
      const status = body.querySelector('#bulkStatus').value;
      const ids = Array.from(body.querySelectorAll('[data-check]:checked')).map((c) => c.dataset.check);
      if (!status) return toast('Pick a status first', 'error');
      if (!ids.length) return toast('Select at least one applicant', 'error');

      bulkBtn.disabled = true;
      try {
        const res = await api('/company/applications/bulk', { method: 'PATCH', body: { ids, status } });
        toast(res.message, 'ok');
        openApplicants(state.currentJob._id);
        loadDashboard();
      } catch (err) {
        toast(err.message, 'error');
        bulkBtn.disabled = false;
      }
    };
  }
}

/* ------------------------------------------------------------------ */
/* interview scheduling (Google Meet / Zoom / Jitsi / custom link)      */
/* ------------------------------------------------------------------ */
let meetingProviders = null;

async function loadMeetingProviders() {
  if (meetingProviders) return meetingProviders;
  try {
    const res = await api('/company/meeting-providers');
    meetingProviders = res.providers;
  } catch (err) {
    meetingProviders = { google_meet: false, zoom: false, jitsi: true, custom: true, defaultProvider: 'jitsi' };
  }
  return meetingProviders;
}

const PROVIDER_LABEL = {
  google_meet: 'Google Meet',
  zoom: 'Zoom',
  jitsi: 'Jitsi (fallback)',
  custom: 'Paste my own link'
};

function providerLabel(provider) {
  return PROVIDER_LABEL[provider] || 'Video call';
}

async function openInterviewForm(applicationId) {
  const application = state.applicants.find((a) => a._id === applicationId);
  const iv = (application && application.interview) || {};
  const providers = await loadMeetingProviders();

  const preferred =
    iv.meetingProvider && iv.meetingProvider !== 'none'
      ? iv.meetingProvider
      : providers.defaultProvider || (providers.google_meet ? 'google_meet' : 'jitsi');

  const localValue = iv.scheduledAt ? new Date(iv.scheduledAt).toISOString().slice(0, 16) : '';
  const options = ['google_meet', 'zoom', 'jitsi', 'custom']
    .map((key) => {
      const configured = key === 'custom' || providers[key];
      const suffix = configured ? '' : ' — not configured';
      return `<option value="${key}" ${key === preferred ? 'selected' : ''}>${providerLabel(key)}${suffix}</option>`;
    })
    .join('');

  Shell.openModal(
    `Schedule interview · ${application?.student?.name || 'Candidate'}`,
    `
    <div class="row">
      <div class="field">
        <label for="ivMode">Interview type</label>
        <select id="ivMode">
          <option value="video" ${iv.mode === 'video' || !iv.mode ? 'selected' : ''}>Video call</option>
          <option value="in_person" ${iv.mode === 'in_person' ? 'selected' : ''}>In person</option>
          <option value="phone" ${iv.mode === 'phone' ? 'selected' : ''}>Phone</option>
        </select>
      </div>
      <div class="field">
        <label for="ivDuration">Duration (minutes)</label>
        <input id="ivDuration" type="number" min="10" max="240" value="${iv.durationMinutes || 30}" />
      </div>
    </div>
    <div class="field">
      <label for="ivWhen">Date &amp; time</label>
      <input id="ivWhen" type="datetime-local" value="${localValue}" />
    </div>

    <div id="videoFields">
      <div class="field">
        <label for="ivProvider">Meeting provider</label>
        <select id="ivProvider">${options}</select>
        <div class="hint" id="providerHint"></div>
      </div>
      <div class="field">
        <label for="ivLink">Meeting link</label>
        <input id="ivLink" type="text" placeholder="https://meet.google.com/… or https://zoom.us/j/…"
          value="${esc(iv.meetingLink || '')}" />
        <div class="hint">Leave blank to create the meeting automatically with the selected provider.</div>
      </div>
      ${
        iv.meetingPasscode
          ? `<div class="banner info" style="margin-bottom:12px;">Meeting passcode: <strong>${esc(
              iv.meetingPasscode
            )}</strong></div>`
          : ''
      }
    </div>

    <div id="placeFields" class="hidden">
      <div class="field">
        <label for="ivLocation">Venue</label>
        <input id="ivLocation" type="text" placeholder="Placement Cell, Block B" value="${esc(iv.location || '')}" />
      </div>
    </div>

    <div class="field">
      <label for="ivNotes">Notes for the candidate</label>
      <textarea id="ivNotes" placeholder="Bring your resume and college ID.">${esc(iv.notes || '')}</textarea>
    </div>

    <div class="flex" style="margin-top:6px;">
      <button id="saveInterview">Save interview</button>
      ${iv.status === 'scheduled' ? '<button class="ghost" id="cancelInterview">Cancel interview</button>' : ''}
      <button class="ghost" id="backToApplicants">Back to applicants</button>
    </div>`
  );

  const modeEl = document.getElementById('ivMode');
  const providerEl = document.getElementById('ivProvider');
  const linkEl = document.getElementById('ivLink');
  const hintEl = document.getElementById('providerHint');

  const refreshHint = () => {
    const key = providerEl.value;
    const configured = key === 'custom' || providers[key];
    if (key === 'custom') {
      hintEl.textContent = 'Paste the meeting URL your team already created (Zoom, Meet, Teams, anything).';
      linkEl.placeholder = 'https://…';
    } else if (configured) {
      hintEl.textContent = `${providerLabel(key)} is configured — the meeting is created automatically if you leave the link empty.`;
      linkEl.placeholder = 'Leave blank to auto-create';
    } else {
      hintEl.textContent = `${providerLabel(
        key
      )} credentials are not set on the server. Paste a link, or configure the provider in backend/.env.`;
      linkEl.placeholder = 'https://… (required)';
    }
  };

  const toggleMode = () => {
    const isVideo = modeEl.value === 'video';
    document.getElementById('videoFields').classList.toggle('hidden', !isVideo);
    document.getElementById('placeFields').classList.toggle('hidden', isVideo);
  };

  modeEl.onchange = toggleMode;
  providerEl.onchange = refreshHint;
  toggleMode();
  refreshHint();

  document.getElementById('backToApplicants').onclick = () => openApplicants(state.currentJob._id);

  document.getElementById('saveInterview').onclick = async (e) => {
    const scheduledAt = document.getElementById('ivWhen').value;
    if (!scheduledAt) return toast('Pick a date and time', 'error');

    const mode = modeEl.value;
    const provider = providerEl.value;
    const link = linkEl.value.trim();
    const configured = provider === 'custom' || providers[provider];

    if (mode === 'video' && provider === 'custom' && !link) {
      return toast('Paste a meeting link, or pick a provider', 'error');
    }
    if (mode === 'video' && !configured && !link) {
      return toast(`${providerLabel(provider)} is not configured — paste a link instead`, 'error');
    }

    const payload = {
      mode,
      scheduledAt: new Date(scheduledAt).toISOString(),
      durationMinutes: Number(document.getElementById('ivDuration').value) || 30,
      provider: mode === 'video' ? provider : undefined,
      meetingLink: mode === 'video' ? link : '',
      location: mode === 'video' ? '' : document.getElementById('ivLocation').value.trim(),
      notes: document.getElementById('ivNotes').value.trim()
    };

    const btn = e.target;
    btn.disabled = true;
    btn.textContent = 'Saving…';
    try {
      const res = await api(`/company/applications/${applicationId}/interview`, {
        method: 'PATCH',
        body: payload
      });
      const created = res.application?.interview?.meetingProvider;
      toast(
        created && created !== 'none'
          ? `Interview scheduled on ${providerLabel(created)} — candidate notified`
          : 'Interview scheduled — candidate notified',
        'ok'
      );
      openApplicants(state.currentJob._id);
      loadDashboard();
    } catch (err) {
      toast(err.message, 'error');
      btn.disabled = false;
      btn.textContent = 'Save interview';
    }
  };

  const cancelBtn = document.getElementById('cancelInterview');
  if (cancelBtn) {
    cancelBtn.onclick = async () => {
      const ok = await confirmDialog({
        title: 'Cancel interview?',
        message: 'The candidate will be notified and the meeting link will stop working.',
        confirmText: 'Cancel interview',
        danger: true
      });
      if (!ok) return;
      try {
        await api(`/company/applications/${applicationId}/interview`, { method: 'DELETE' });
        toast('Interview cancelled', 'ok');
        openApplicants(state.currentJob._id);
      } catch (err) {
        toast(err.message, 'error');
      }
    };
  }
}

/* ------------------------------------------------------------------ */
/* screening tests                                                     */
/* ------------------------------------------------------------------ */
async function loadAssessments() {
  const el = document.getElementById('assessmentTable');
  el.innerHTML = Skeleton.table(3, 6);
  try {
    const data = await api(`/company/jobs${qs({ page: 1, limit: 50 })}`);
    state.assessmentJobs = data.jobs;

    const jobs = data.jobs.filter((j) => j.status !== 'removed');
    if (!jobs.length) {
      el.innerHTML = emptyState('No jobs to attach a test to', 'Post a job first.');
      document.getElementById('assessmentPager').innerHTML = '';
    } else {
      const details = await Promise.all(
        jobs.map((j) =>
          api(`/company/jobs/${j._id}/assessment`)
            .then((r) => ({ job: j, ...r }))
            .catch(() => ({ job: j, assessment: null, attemptCount: 0 }))
        )
      );
      state.assessmentDetails = details;

      el.innerHTML = `
        <div class="table-wrap">
          <table>
            <thead>
              <tr><th>Job</th><th>Test</th><th class="num">Questions</th><th class="num">Duration</th><th class="num">Pass mark</th><th class="num">Attempts</th><th class="num">Actions</th></tr>
            </thead>
            <tbody>
              ${details
                .map(({ job, assessment, attemptCount }) => {
                  const a = assessment;
                  return `
                  <tr>
                    <td><strong>${esc(job.title)}</strong><span class="sub">${esc(job.location || '')}${
                    job.assessmentRequired ? ' · required to apply' : ''
                  }</span></td>
                    <td class="small">${a ? esc(a.title) : '<span class="muted">not set</span>'}</td>
                    <td class="num">${a ? a.questions.length : '—'}</td>
                    <td class="num">${a ? `${a.durationMinutes}m` : '—'}</td>
                    <td class="num">${a ? `${a.passMark}%` : '—'}</td>
                    <td class="num">${a ? attemptCount || 0 : '—'}</td>
                    <td class="num">
                      <div class="btn-row" style="justify-content:flex-end;">
                        <button class="sm" data-build="${job._id}">${a ? 'Edit test' : 'Create test'}</button>
                        ${a ? `<button class="ghost xs" data-results="${a._id}">Results</button>` : ''}
                        ${a ? `<button class="ghost xs" data-remove-test="${job._id}">Remove</button>` : ''}
                      </div>
                    </td>
                  </tr>`;
                })
                .join('')}
            </tbody>
          </table>
        </div>`;

      el.querySelectorAll('[data-build]').forEach((btn) => {
        btn.onclick = () => openAssessmentBuilder(btn.dataset.build);
      });
      el.querySelectorAll('[data-results]').forEach((btn) => {
        btn.onclick = () => openAssessmentResults(btn.dataset.results);
      });
      el.querySelectorAll('[data-remove-test]').forEach((btn) => {
        btn.onclick = async () => {
          const ok = await confirmDialog({
            title: 'Remove screening test?',
            message: 'Every attempt and score recorded for this test will be deleted as well.',
            confirmText: 'Remove test',
            danger: true
          });
          if (!ok) return;
          try {
            await api(`/company/jobs/${btn.dataset.removeTest}/assessment`, { method: 'DELETE' });
            toast('Screening test removed', 'ok');
            loadAssessments();
          } catch (err) {
            toast(err.message, 'error');
          }
        };
      });
    }

    loadInterviewSchedule();
  } catch (err) {
    el.innerHTML = `<div class="empty">${esc(err.message)}</div>`;
  }
}

function questionRow(q = { text: '', options: ['', '', '', ''], correctIndex: 0, marks: 1 }) {
  const options = q.options && q.options.length ? q.options : ['', '', '', ''];
  return `
    <div class="card" style="padding:12px; margin-bottom:10px;" data-question>
      <div class="flex between" style="margin-bottom:8px;">
        <strong class="small">Question</strong>
        <button class="ghost xs" type="button" data-remove-q>Remove</button>
      </div>
      <input type="text" data-q-text placeholder="Question text" value="${esc(q.text)}" style="margin-bottom:8px;" />
      ${options
        .map(
          (opt, i) => `
        <div class="flex" style="margin-bottom:6px;">
          <label class="check" style="min-width:64px;">
            <input type="radio" name="correct-${Math.random().toString(36).slice(2, 7)}" data-correct ${i === q.correctIndex ? 'checked' : ''} />
            correct
          </label>
          <input type="text" data-option placeholder="Option ${i + 1}" value="${esc(opt)}" />
        </div>`
        )
        .join('')}
      <div class="flex" style="margin-top:6px;">
        <label class="check" style="gap:6px;">Marks <input type="number" min="1" max="10" data-marks value="${q.marks || 1}" style="width:70px;" /></label>
      </div>
    </div>`;
}

function openAssessmentBuilder(jobId) {
  const detail = (state.assessmentDetails || []).find((d) => String(d.job._id) === String(jobId));
  const job = detail?.job || state.jobs.find((j) => String(j._id) === String(jobId));
  const a = detail?.assessment;

  const questions = a && a.questions.length ? a.questions : [{}];

  Shell.openModal(
    `${a ? 'Edit' : 'Create'} screening test · ${job?.title || ''}`,
    `
    <div class="banner info" style="margin-bottom:14px;">
      Students must score at least the pass mark before the Apply button unlocks for this job.
    </div>
    <div class="field">
      <label for="aTitle">Test title</label>
      <input id="aTitle" type="text" value="${esc(a?.title || `${job?.title || 'Job'} · Screening test`)}" />
    </div>
    <div class="row-3">
      <div class="field">
        <label for="aDuration">Duration (minutes)</label>
        <input id="aDuration" type="number" min="5" max="180" value="${a?.durationMinutes || 20}" />
      </div>
      <div class="field">
        <label for="aPass">Pass mark (%)</label>
        <input id="aPass" type="number" min="0" max="100" value="${a?.passMark ?? 60}" />
      </div>
      <div class="field">
        <label for="aActive">Status</label>
        <select id="aActive">
          <option value="true" ${!a || a.isActive ? 'selected' : ''}>Active</option>
          <option value="false" ${a && !a.isActive ? 'selected' : ''}>Paused</option>
        </select>
      </div>
    </div>
    <div class="field">
      <label for="aInstructions">Instructions shown to students</label>
      <textarea id="aInstructions">${esc(a?.instructions || 'Answer all questions. The test auto-submits when time runs out.')}</textarea>
    </div>

    <div class="flex between" style="margin-bottom:8px;">
      <strong class="small">Questions</strong>
      <button class="ghost sm" type="button" id="addQuestion">Add question</button>
    </div>
    <div id="questionList">${questions.map((q) => questionRow(q)).join('')}</div>

    <div class="flex" style="margin-top:10px;">
      <button id="saveAssessment">Save test</button>
      <button class="ghost" id="closeBuilder">Close</button>
    </div>`
  );

  const list = document.getElementById('questionList');

  const wire = () => {
    list.querySelectorAll('[data-remove-q]').forEach((btn) => {
      btn.onclick = () => {
        if (list.querySelectorAll('[data-question]').length === 1) return toast('At least one question is required', 'error');
        btn.closest('[data-question]').remove();
      };
    });
    list.querySelectorAll('[data-question]').forEach((card, index) => {
      card.querySelectorAll('[data-correct]').forEach((radio, i) => {
        radio.name = `correct-${index}`;
        radio.checked = i === 0 && !card.querySelector('[data-correct]:checked') ? radio.checked : radio.checked;
      });
    });
  };
  wire();

  document.getElementById('addQuestion').onclick = () => {
    list.insertAdjacentHTML('beforeend', questionRow({}));
    wire();
  };

  document.getElementById('closeBuilder').onclick = () => Shell.closeModal();

  document.getElementById('saveAssessment').onclick = async () => {
    const cards = Array.from(list.querySelectorAll('[data-question]'));
    const questionsPayload = cards.map((card) => {
      const text = card.querySelector('[data-q-text]').value.trim();
      const options = Array.from(card.querySelectorAll('[data-option]')).map((i) => i.value.trim());
      const radios = Array.from(card.querySelectorAll('[data-correct]'));
      const correctIndex = Math.max(0, radios.findIndex((r) => r.checked));
      const marks = Number(card.querySelector('[data-marks]').value) || 1;
      return { text, options, correctIndex, marks };
    });

    if (questionsPayload.some((q) => !q.text)) return toast('Every question needs text', 'error');
    if (questionsPayload.some((q) => q.options.some((o) => !o))) {
      return toast('Every option needs text', 'error');
    }

    const payload = {
      title: document.getElementById('aTitle').value.trim(),
      instructions: document.getElementById('aInstructions').value.trim(),
      durationMinutes: Number(document.getElementById('aDuration').value) || 20,
      passMark: Number(document.getElementById('aPass').value) || 0,
      isActive: document.getElementById('aActive').value === 'true',
      questions: questionsPayload
    };

    const btn = document.getElementById('saveAssessment');
    btn.disabled = true;
    try {
      await api(`/company/jobs/${jobId}/assessment`, { method: 'PUT', body: payload });
      toast('Screening test saved', 'ok');
      Shell.closeModal();
      loadAssessments();
    } catch (err) {
      toast(err.message, 'error');
      btn.disabled = false;
    }
  };
}

async function openAssessmentResults(assessmentId) {
  try {
    const data = await api(`/company/assessments/${assessmentId}/results`);
    Shell.openModal(
      `Results · ${data.assessment.title}`,
      `
      <div class="grid g-4" style="gap:10px; margin-bottom:14px;">
        <div><div class="small muted">Attempts</div><strong>${data.summary.attempts}</strong></div>
        <div><div class="small muted">Passed</div><strong>${data.summary.passed}</strong></div>
        <div><div class="small muted">Failed</div><strong>${data.summary.failed}</strong></div>
        <div><div class="small muted">Pass rate</div><strong>${data.summary.passRate}%</strong></div>
      </div>
      ${
        data.attempts.length
          ? `<div class="table-wrap"><table>
              <thead><tr><th>Student</th><th>Branch</th><th class="num">Score</th><th class="num">%</th><th>Result</th><th>Submitted</th></tr></thead>
              <tbody>
                ${data.attempts
                  .map((t) => {
                    const p = t.student?.studentProfile || {};
                    return `<tr>
                      <td><strong>${esc(t.student?.name || '—')}</strong><span class="sub">${esc(
                      t.student?.email || ''
                    )}</span></td>
                      <td class="small">${esc(p.branch || '—')}</td>
                      <td class="num">${t.score}/${t.totalMarks}</td>
                      <td class="num">${t.percentage}%</td>
                      <td>${t.passed ? '<span class="badge selected">Passed</span>' : '<span class="badge rejected">Failed</span>'}</td>
                      <td class="small muted">${fmtDate(t.submittedAt)}</td>
                    </tr>`;
                  })
                  .join('')}
              </tbody></table></div>`
          : '<p class="small muted">No attempts yet.</p>'
      }`
    );
  } catch (err) {
    toast(err.message, 'error');
  }
}

/* ------------------------------------------------------------------ */
/* interview schedule                                                  */
/* ------------------------------------------------------------------ */
async function loadInterviewSchedule() {
  const el = document.getElementById('interviewTable');
  if (!el) return;
  el.innerHTML = Skeleton.table(3, 5);
  try {
    const { interviews } = await api('/company/interviews');
    if (!interviews.length) {
      el.innerHTML = emptyState('No interviews booked yet', 'Open a job → Applicants → Schedule.');
      return;
    }
    el.innerHTML = `
      <div class="table-wrap">
        <table>
          <thead><tr><th>When</th><th>Candidate</th><th>Role</th><th>Type</th><th>Join</th><th>Status</th></tr></thead>
          <tbody>
            ${interviews
              .map((a) => {
                const iv = a.interview || {};
                return `
                <tr>
                  <td class="small"><strong>${fmtDateTime(iv.scheduledAt)}</strong><span class="sub">${
                  iv.durationMinutes || 30
                } min</span></td>
                  <td>${esc(a.student?.name || '—')}</td>
                  <td class="small">${esc(a.job?.title || '—')}</td>
                  <td><span class="chip">${esc(
                    iv.mode === 'video' ? providerLabel(iv.meetingProvider) : String(iv.mode || '').replace('_', ' ')
                  )}</span></td>
                  <td>${
                    iv.meetingLink
                      ? `<a href="${esc(iv.meetingLink)}" target="_blank" rel="noopener">Open room</a>`
                      : `<span class="small muted">${esc(iv.location || '—')}</span>`
                  }</td>
                  <td>${statusBadge(iv.status)}</td>
                </tr>`;
              })
              .join('')}
          </tbody>
        </table>
      </div>`;
  } catch (err) {
    el.innerHTML = `<div class="empty">${esc(err.message)}</div>`;
  }
}

document.getElementById('refreshInterviews').onclick = () => loadInterviewSchedule();
