const user = guard('admin');

const NAV = [
  { key: 'overview', label: 'Overview', icon: 'chart', subtitle: 'Campus placement at a glance' },
  { key: 'companies', label: 'Companies', icon: 'building', subtitle: 'Verification and accounts', badge: true },
  { key: 'students', label: 'Students', icon: 'users', subtitle: 'Accounts and placement status' },
  { key: 'applications', label: 'Applications', icon: 'file', subtitle: 'Cross-company monitor' },
  { key: 'activity', label: 'Activity log', icon: 'activity', subtitle: 'Audit trail' }
];

const loaders = {
  overview: loadOverview,
  companies: () => loadCompanies(1),
  students: () => loadStudents(1),
  applications: () => loadApplications(1),
  activity: () => loadActivity(1)
};

if (user) {
  Shell.mount({
    title: 'Placement Cell',
    subtitle: 'Placement Portal',
    nav: NAV,
    onNavigate: (key) => {
      if (loaders[key]) loaders[key]();
    }
  });
}

/* ------------------------------------------------------------------ */
/* overview                                                            */
/* ------------------------------------------------------------------ */
async function loadOverview() {
  try {
    const { dashboard } = await api('/admin/dashboard');

    document.getElementById('kpiStudents').textContent = dashboard.totalStudents;
    document.getElementById('kpiUnplaced').textContent = `${dashboard.unplacedStudents} unplaced`;
    document.getElementById('kpiCompanies').textContent = dashboard.totalCompanies;
    document.getElementById('kpiPending').textContent = `${dashboard.pendingCompanies} pending approval`;
    document.getElementById('kpiJobs').textContent = dashboard.totalJobs;
    document.getElementById('kpiOpenJobs').textContent = `${dashboard.openJobs} currently open`;
    document.getElementById('kpiPlaced').textContent = dashboard.studentsPlaced;
    document.getElementById('kpiRate').textContent = `${dashboard.placementRate}% placement rate`;
    document.getElementById('kpiApplications').textContent = dashboard.totalApplications;
    document.getElementById('kpiConversion').textContent = `${dashboard.funnel.conversionRate}% conversion`;

    Shell.setBadge('companies', dashboard.pendingCompanies);

    renderTrend(dashboard.trend);
    renderDonut(dashboard.funnel);
    renderBranches(dashboard.branchWise);
    renderPackages(dashboard.packages);
    renderRecruiters(dashboard.topRecruiters);
    renderActivity(dashboard.recentActivity, 'recentActivity', 6);
  } catch (err) {
    toast(err.message, 'error');
  }
}

function renderTrend(trend) {
  document.getElementById('trendChart').innerHTML = Chart.line({
    labels: trend.labels,
    series: [
      { name: 'Applications', data: trend.applications, color: Chart.COLORS.brand },
      { name: 'Selected', data: trend.selected, color: Chart.COLORS.ok }
    ],
    height: 200
  });
}

function renderDonut(funnel) {
  const b = funnel.byStatus;
  document.getElementById('statusDonut').innerHTML = Chart.donut({
    items: [
      { label: 'Applied', value: b.applied, color: Chart.COLORS.info },
      { label: 'Shortlisted', value: b.shortlisted, color: Chart.COLORS.warn },
      { label: 'Selected', value: b.selected, color: Chart.COLORS.ok },
      { label: 'Rejected', value: b.rejected, color: Chart.COLORS.bad }
    ],
    centerValue: funnel.total,
    centerLabel: 'applications'
  });
}

function renderBranches(rows) {
  const el = document.getElementById('branchTable');
  if (!rows || !rows.length) {
    el.innerHTML = emptyState('No student data yet');
    return;
  }
  el.innerHTML = `
    <div class="table-wrap">
      <table>
        <thead>
          <tr><th>Branch</th><th class="num">Students</th><th class="num">Placed</th><th class="num">Unplaced</th><th style="width:180px;">Rate</th></tr>
        </thead>
        <tbody>
          ${rows
            .map(
              (r) => `
            <tr>
              <td><strong>${esc(r.branch)}</strong></td>
              <td class="num">${r.totalStudents}</td>
              <td class="num">${r.placed}</td>
              <td class="num">${r.unplaced}</td>
              <td>
                <div class="flex" style="gap:8px;">
                  <div class="bar-track" style="flex:1;"><div class="bar-fill" style="width:${r.placementRate}%"></div></div>
                  <span class="small" style="min-width:38px; text-align:right;">${r.placementRate}%</span>
                </div>
              </td>
            </tr>`
            )
            .join('')}
        </tbody>
      </table>
    </div>`;
}

function renderPackages(p) {
  document.getElementById('packageStats').innerHTML = `
    <div class="grid g-3" style="gap:10px;">
      <div><div class="small muted">Average</div><strong style="font-size:17px;">₹${p.averagePackage}L</strong></div>
      <div><div class="small muted">Highest</div><strong style="font-size:17px;">₹${p.highestPackage}L</strong></div>
      <div><div class="small muted">Lowest</div><strong style="font-size:17px;">₹${p.lowestPackage}L</strong></div>
    </div>
    <div class="divider"></div>
    <div class="flex between small muted"><span>Jobs with package data</span><strong>${p.jobsWithPackage}</strong></div>`;
}

function renderRecruiters(rows) {
  const el = document.getElementById('topRecruiters');
  if (!rows || !rows.length) {
    el.innerHTML = '<p class="small muted">No selections recorded yet.</p>';
    return;
  }
  el.innerHTML = Chart.bars({
    items: rows.map((r) => ({ label: r.company, value: r.selected })),
    color: Chart.COLORS.ok
  });
}

function renderActivity(rows, targetId, limit) {
  const el = document.getElementById(targetId);
  if (!rows || !rows.length) {
    el.innerHTML = '<p class="small muted">No activity recorded yet.</p>';
    return;
  }
  el.innerHTML = `
    <div class="timeline">
      ${rows
        .slice(0, limit || rows.length)
        .map(
          (a) => `
        <div class="tl-item">
          <div class="tl-title">${esc(a.description || a.action)}</div>
          <div class="tl-meta">${esc(a.actor?.name || 'System')} · ${esc(a.action)} · ${fmtRelative(a.createdAt)}</div>
        </div>`
        )
        .join('')}
    </div>`;
}

document.getElementById('exportCsv').onclick = async () => {
  try {
    const res = await fetch(`${API_ORIGIN}/api/admin/reports/placed.csv`, {
      headers: { Authorization: `Bearer ${Auth.token()}` }
    });
    if (!res.ok) throw new Error('Export failed');
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'placed_students.csv';
    a.click();
    URL.revokeObjectURL(url);
    toast('CSV downloaded', 'ok');
  } catch (err) {
    toast(err.message, 'error');
  }
};

/* ------------------------------------------------------------------ */
/* companies                                                           */
/* ------------------------------------------------------------------ */
async function loadCompanies(page = 1) {
  const el = document.getElementById('companyTable');
  const params = {
    status: document.getElementById('companyFilter').value,
    q: document.getElementById('companySearch').value.trim(),
    page,
    limit: 10
  };
  el.innerHTML = Skeleton.table(5, 6);

  try {
    const data = await api(`/admin/companies${qs(params)}`);

    if (!data.companies.length) {
      el.innerHTML = emptyState('No companies in this state');
      document.getElementById('companyPager').innerHTML = '';
      return;
    }

    el.innerHTML = `
      <div class="table-wrap">
        <table>
          <thead>
            <tr><th>Company</th><th>Details</th><th class="num">Jobs</th><th class="num">Applications</th><th>Status</th><th class="num">Actions</th></tr>
          </thead>
          <tbody>
            ${data.companies
              .map((c) => {
                const p = c.companyProfile || {};
                const actions =
                  c.approvalStatus === 'approved'
                    ? `<button class="bad xs" data-approve="${c._id}" data-status="revoked">Revoke</button>`
                    : `<button class="ok xs" data-approve="${c._id}" data-status="approved">Approve</button>
                       <button class="ghost xs" data-approve="${c._id}" data-status="rejected">Reject</button>`;
                return `
                <tr>
                  <td><strong>${esc(c.name)}</strong><span class="sub">${esc(c.email)}</span></td>
                  <td class="small">${esc(p.industry || '—')}<br />${esc(p.hrName || '')}${
                  p.hrContact ? ` · ${esc(p.hrContact)}` : ''
                }<br />${
                  p.website
                    ? `<a href="${esc(p.website)}" target="_blank" rel="noopener">website</a>`
                    : '<span class="muted">no website</span>'
                }</td>
                  <td class="num">${c.jobsPosted}</td>
                  <td class="num">${c.applications}</td>
                  <td>${statusBadge(c.approvalStatus)}</td>
                  <td class="num">
                    <div class="btn-row" style="justify-content:flex-end;">
                      ${actions}
                      <button class="ghost xs" data-detail="${c._id}">View</button>
                    </div>
                  </td>
                </tr>`;
              })
              .join('')}
          </tbody>
        </table>
      </div>`;

    el.querySelectorAll('[data-approve]').forEach((btn) => {
      btn.onclick = async () => {
        const status = btn.dataset.status;
        const ok = await confirmDialog({
          title: `Mark company as ${status}?`,
          message:
            status === 'approved'
              ? 'The company will be able to post jobs immediately.'
              : 'Their live jobs will be hidden from students until they are approved again.',
          confirmText: `Mark ${status}`,
          danger: status !== 'approved'
        });
        if (!ok) return;
        btn.disabled = true;
        try {
          await api(`/admin/companies/${btn.dataset.approve}/approval`, {
            method: 'PATCH',
            body: { status }
          });
          toast(`Company ${status}`, 'ok');
          loadCompanies(page);
          loadOverview();
        } catch (err) {
          toast(err.message, 'error');
          btn.disabled = false;
        }
      };
    });

    el.querySelectorAll('[data-detail]').forEach((btn) => {
      btn.onclick = () => showCompany(btn.dataset.detail);
    });

    document.getElementById('companyPager').innerHTML = Shell.pager(data, (p) => loadCompanies(p), 'companyPager');
  } catch (err) {
    el.innerHTML = `<div class="empty">${esc(err.message)}</div>`;
  }
}

document.getElementById('companyFilter').onchange = () => loadCompanies(1);
document.getElementById('companySearch').addEventListener('input', debounce(() => loadCompanies(1)));

async function showCompany(id) {
  try {
    const data = await api(`/admin/companies/${id}`);
    const c = data.company;
    const p = c.companyProfile || {};
    Shell.openModal(
      c.name,
      `
      <div class="flex between" style="margin-bottom:12px;">
        <div>
          <div class="small muted">${esc(c.email)}</div>
          <div class="small">${esc(p.industry || '—')}${p.location ? ` · ${esc(p.location)}` : ''}</div>
        </div>
        ${statusBadge(c.approvalStatus)}
      </div>
      <div class="grid g-3" style="gap:10px;">
        <div><div class="small muted">Jobs posted</div><strong>${data.jobs.length}</strong></div>
        <div><div class="small muted">Applications</div><strong>${data.funnel.total}</strong></div>
        <div><div class="small muted">Selected</div><strong>${data.funnel.byStatus.selected}</strong></div>
      </div>
      <div class="divider"></div>
      <h3 style="margin-bottom:8px;">Jobs</h3>
      ${
        data.jobs.length
          ? `<div class="table-wrap"><table><thead><tr><th>Role</th><th>Deadline</th><th>Status</th></tr></thead><tbody>
              ${data.jobs
                .map(
                  (j) =>
                    `<tr><td>${esc(j.title)}</td><td class="small">${fmtDate(j.deadline)}</td><td>${statusBadge(
                      j.status
                    )}</td></tr>`
                )
                .join('')}
            </tbody></table></div>`
          : '<p class="small muted">No jobs posted.</p>'
      }
      <div class="divider"></div>
      <h3 style="margin-bottom:8px;">Recent applicants</h3>
      ${
        data.applications.length
          ? `<div class="table-wrap"><table><thead><tr><th>Student</th><th>Role</th><th>Status</th></tr></thead><tbody>
              ${data.applications
                .map(
                  (a) =>
                    `<tr><td>${esc(a.student?.name || '—')}</td><td class="small">${esc(
                      a.job?.title || '—'
                    )}</td><td>${statusBadge(a.status)}</td></tr>`
                )
                .join('')}
            </tbody></table></div>`
          : '<p class="small muted">No applications yet.</p>'
      }`
    );
  } catch (err) {
    toast(err.message, 'error');
  }
}

/* ------------------------------------------------------------------ */
/* students                                                            */
/* ------------------------------------------------------------------ */
async function loadStudents(page = 1) {
  const el = document.getElementById('studentTable');
  const params = {
    q: document.getElementById('studentSearch').value.trim(),
    branch: document.getElementById('studentBranch').value,
    placed: document.getElementById('studentPlaced').value,
    page,
    limit: 10
  };
  el.innerHTML = Skeleton.table(5, 7);

  try {
    const data = await api(`/admin/students${qs(params)}`);

    if (!data.students.length) {
      el.innerHTML = emptyState('No students match these filters');
      document.getElementById('studentPager').innerHTML = '';
      return;
    }

    el.innerHTML = `
      <div class="table-wrap">
        <table>
          <thead>
            <tr><th>Student</th><th>Branch</th><th class="num">CGPA</th><th class="num">Backlogs</th><th>Resume</th><th>Placed</th><th>Account</th><th class="num">Actions</th></tr>
          </thead>
          <tbody>
            ${data.students
              .map((s) => {
                const p = s.studentProfile || {};
                return `
                <tr>
                  <td><strong>${esc(s.name)}</strong><span class="sub">${esc(p.rollNumber || '—')} · ${esc(
                  s.email
                )}</span></td>
                  <td>${esc(p.branch || '—')}</td>
                  <td class="num">${p.cgpa ?? '—'}</td>
                  <td class="num">${p.backlogs ?? 0}</td>
                  <td>${
                    p.resumeUrl
                      ? `<a href="${esc(fileUrl(p.resumeUrl))}" target="_blank" rel="noopener">PDF</a>`
                      : '<span class="small muted">—</span>'
                  }</td>
                  <td>${
                    s.placed
                      ? `<span class="badge selected">Placed</span><span class="sub">${esc(
                          s.placement?.company || ''
                        )}</span>`
                      : '<span class="badge neutral">Open</span>'
                  }</td>
                  <td>${
                    s.isActive
                      ? '<span class="badge open">Active</span>'
                      : '<span class="badge blocked">Blocked</span>'
                  }</td>
                  <td class="num">
                    <div class="btn-row" style="justify-content:flex-end;">
                      <button class="ghost xs" data-toggle="${s._id}" data-active="${s.isActive}">${
                  s.isActive ? 'Block' : 'Unblock'
                }</button>
                      <button class="bad xs" data-delete="${s._id}">Delete</button>
                    </div>
                  </td>
                </tr>`;
              })
              .join('')}
          </tbody>
        </table>
      </div>`;

    el.querySelectorAll('[data-toggle]').forEach((btn) => {
      btn.onclick = async () => {
        try {
          await api(`/admin/users/${btn.dataset.toggle}/active`, {
            method: 'PATCH',
            body: { isActive: btn.dataset.active !== 'true' }
          });
          toast('Account updated', 'ok');
          loadStudents(page);
        } catch (err) {
          toast(err.message, 'error');
        }
      };
    });

    el.querySelectorAll('[data-delete]').forEach((btn) => {
      btn.onclick = async () => {
        const ok = await confirmDialog({
          title: 'Delete this student?',
          message: 'The account and every application they submitted will be permanently deleted. This cannot be undone.',
          confirmText: 'Delete permanently',
          danger: true
        });
        if (!ok) return;
        try {
          await api(`/admin/users/${btn.dataset.delete}`, { method: 'DELETE' });
          toast('Student deleted', 'ok');
          loadStudents(page);
          loadOverview();
        } catch (err) {
          toast(err.message, 'error');
        }
      };
    });

    document.getElementById('studentPager').innerHTML = Shell.pager(data, (p) => loadStudents(p), 'studentPager');
  } catch (err) {
    el.innerHTML = `<div class="empty">${esc(err.message)}</div>`;
  }
}

document.getElementById('studentSearch').addEventListener('input', debounce(() => loadStudents(1)));
document.getElementById('studentBranch').onchange = () => loadStudents(1);
document.getElementById('studentPlaced').onchange = () => loadStudents(1);

/* ------------------------------------------------------------------ */
/* applications                                                        */
/* ------------------------------------------------------------------ */
async function loadApplications(page = 1) {
  const el = document.getElementById('appTable');
  const params = { status: document.getElementById('appStatusFilter').value, page, limit: 15 };
  el.innerHTML = Skeleton.table(6, 6);

  try {
    const data = await api(`/admin/applications${qs(params)}`);

    if (!data.applications.length) {
      el.innerHTML = emptyState('No applications for this filter');
      document.getElementById('appPager').innerHTML = '';
      return;
    }

    el.innerHTML = `
      <div class="table-wrap">
        <table>
          <thead>
            <tr><th>Student</th><th>Branch / CGPA</th><th>Role</th><th>Company</th><th>Status</th><th>Interview</th><th>Applied</th></tr>
          </thead>
          <tbody>
            ${data.applications
              .map((a) => {
                const p = a.student?.studentProfile || {};
                return `
                <tr>
                  <td><strong>${esc(a.student?.name || '—')}</strong><span class="sub">${esc(
                  p.rollNumber || ''
                )}</span></td>
                  <td class="small">${esc(p.branch || '—')} · ${p.cgpa ?? '—'}</td>
                  <td>${esc(a.job?.title || '—')}</td>
                  <td>${esc(a.company?.name || '—')}</td>
                  <td>${statusBadge(a.status)}</td>
                  <td class="small">${a.interviewDate ? fmtDateTime(a.interviewDate) : '—'}</td>
                  <td class="small muted">${fmtDate(a.createdAt)}</td>
                </tr>`;
              })
              .join('')}
          </tbody>
        </table>
      </div>`;

    document.getElementById('appPager').innerHTML = Shell.pager(data, (p) => loadApplications(p), 'appPager');
  } catch (err) {
    el.innerHTML = `<div class="empty">${esc(err.message)}</div>`;
  }
}

document.getElementById('appStatusFilter').onchange = () => loadApplications(1);

/* ------------------------------------------------------------------ */
/* activity                                                            */
/* ------------------------------------------------------------------ */
async function loadActivity(page = 1) {
  const el = document.getElementById('activityTable');
  const params = { action: document.getElementById('activitySearch').value.trim(), page, limit: 20 };
  el.innerHTML = Skeleton.table(7, 5);

  try {
    const data = await api(`/admin/activity${qs(params)}`);

    if (!data.activity.length) {
      el.innerHTML = emptyState('No activity recorded');
      document.getElementById('activityPager').innerHTML = '';
      return;
    }

    el.innerHTML = `
      <div class="table-wrap">
        <table>
          <thead><tr><th>When</th><th>Actor</th><th>Action</th><th>Description</th><th>Entity</th></tr></thead>
          <tbody>
            ${data.activity
              .map(
                (a) => `
              <tr>
                <td class="small muted" style="white-space:nowrap;">${fmtDateTime(a.createdAt)}</td>
                <td><strong>${esc(a.actor?.name || 'System')}</strong><span class="sub">${esc(
                  a.actorRole || ''
                )}</span></td>
                <td><span class="chip">${esc(a.action)}</span></td>
                <td class="small">${esc(a.description)}</td>
                <td class="small muted">${esc(a.entity || '—')}</td>
              </tr>`
              )
              .join('')}
          </tbody>
        </table>
      </div>`;

    document.getElementById('activityPager').innerHTML = Shell.pager(data, (p) => loadActivity(p), 'activityPager');
  } catch (err) {
    el.innerHTML = `<div class="empty">${esc(err.message)}</div>`;
  }
}

document.getElementById('activitySearch').addEventListener('input', debounce(() => loadActivity(1)));

/* ------------------------------------------------------------------ */
/* wiring                                                              */
/* ------------------------------------------------------------------ */
document.querySelectorAll('[data-goto]').forEach((btn) => {
  btn.onclick = () => Shell.navigate(btn.dataset.goto);
});
