/* Application chat — shared by students and companies */
const Chat = (() => {
  let state = { applicationId: null, role: null, context: null };

  const bubble = (m, mine) => `
    <div style="display:flex; justify-content:${mine ? 'flex-end' : 'flex-start'}; margin-bottom:8px;">
      <div style="max-width:78%;">
        <div style="
          padding:8px 12px; border-radius:${mine ? '12px 12px 3px 12px' : '12px 12px 12px 3px'};
          background:${mine ? 'var(--brand)' : 'var(--surface-3)'};
          color:${mine ? 'var(--brand-ink)' : 'var(--ink)'};
          font-size:12.5px; line-height:1.5;">${esc(m.body)}</div>
        <div class="small muted" style="text-align:${mine ? 'right' : 'left'}; margin-top:2px;">
          ${fmtRelative(m.createdAt)}
        </div>
      </div>
    </div>`;

  async function open(applicationId) {
    try {
      const data = await api(`/messages/application/${applicationId}`);
      state = { applicationId, role: data.role, context: data.context };
      render(data.messages || []);
      Shell.refreshNotifications();
    } catch (err) {
      toast(err.message, 'error');
    }
  }

  function render(messages) {
    const c = state.context || {};
    Shell.openModal(
      `Messages · ${c.job?.title || 'Application'}`,
      `
      <div class="small muted" style="margin-bottom:10px;">
        ${esc(state.role === 'student' ? c.company?.name || 'Company' : c.student?.name || 'Student')}
        · application status ${esc(c.status || '')}
      </div>
      <div id="chatLog" style="max-height:46vh; overflow-y:auto; padding:6px 2px 10px;">
        ${
          messages.length
            ? messages.map((m) => bubble(m, m.senderRole === state.role)).join('')
            : '<p class="small muted">No messages yet — say hello.</p>'
        }
      </div>
      <form id="chatForm" class="flex" style="gap:8px; align-items:flex-end;">
        <textarea id="chatInput" placeholder="Write a message…" rows="2"
          style="flex:1; min-height:44px; max-height:120px;"></textarea>
        <button type="submit" style="height:40px;">Send</button>
      </form>
      <div class="hint">Messages stay inside the portal — no phone numbers or emails needed.</div>`
    );

    const log = document.getElementById('chatLog');
    log.scrollTop = log.scrollHeight;

    const form = document.getElementById('chatForm');
    form.onsubmit = async (e) => {
      e.preventDefault();
      const input = document.getElementById('chatInput');
      const body = input.value.trim();
      if (!body) return;

      const btn = form.querySelector('button[type="submit"]');
      setBtnLoading(btn);
      try {
        await api(`/messages/application/${state.applicationId}`, { method: 'POST', body: { body } });
        input.value = '';
        const fresh = await api(`/messages/application/${state.applicationId}`);
        render(fresh.messages || []);
      } catch (err) {
        toast(err.message, 'error');
        clearBtnLoading(btn);
      }
    };

    const input = document.getElementById('chatInput');
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        form.requestSubmit();
      }
    });
    setTimeout(() => input.focus(), 60);
  }

  return { open };
})();
