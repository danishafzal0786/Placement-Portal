/**
 * Meeting provider service for video interviews.
 *
 * Supported providers
 *  - zoom         : Zoom "Server-to-Server OAuth" app → creates a real Zoom meeting
 *  - google_meet  : Google Calendar API (OAuth refresh token) → creates a Meet link
 *  - jitsi        : public Jitsi room, no credentials required (fallback)
 *  - custom       : the company pastes its own link (Zoom / Meet / Teams / anything)
 *
 * Every provider is optional: if its credentials are missing the API reports
 * "not configured" instead of failing silently, and the UI asks for a manual link.
 */
const crypto = require('crypto');

const TIMEOUT_MS = Number(process.env.MEETING_TIMEOUT_MS) || 10000;

const zoomConfig = () => ({
  accountId: process.env.ZOOM_ACCOUNT_ID || '',
  clientId: process.env.ZOOM_CLIENT_ID || '',
  clientSecret: process.env.ZOOM_CLIENT_SECRET || ''
});

const googleConfig = () => ({
  clientId: process.env.GOOGLE_CLIENT_ID || '',
  clientSecret: process.env.GOOGLE_CLIENT_SECRET || '',
  refreshToken: process.env.GOOGLE_REFRESH_TOKEN || '',
  calendarId: process.env.GOOGLE_CALENDAR_ID || 'primary'
});

const jitsiBase = () => (process.env.MEETING_BASE_URL || 'https://meet.jit.si').replace(/\/+$/, '');

const isZoomConfigured = () => {
  const c = zoomConfig();
  return Boolean(c.accountId && c.clientId && c.clientSecret);
};

const isGoogleConfigured = () => {
  const c = googleConfig();
  return Boolean(c.clientId && c.clientSecret && c.refreshToken);
};

/** Which providers this deployment can actually create meetings with */
const availability = () => ({
  zoom: isZoomConfigured(),
  google_meet: isGoogleConfigured(),
  jitsi: true,
  custom: true,
  defaultProvider: (process.env.MEETING_PROVIDER || 'jitsi').toLowerCase()
});

const fetchJson = async (url, options = {}) => {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(url, { ...options, signal: controller.signal });
    const text = await res.text();
    let body = {};
    try {
      body = text ? JSON.parse(text) : {};
    } catch (e) {
      body = { raw: text };
    }
    if (!res.ok) {
      const reason =
        body?.reason || body?.error_description || body?.error?.message || body?.message || `HTTP ${res.status}`;
      throw new Error(reason);
    }
    return body;
  } finally {
    clearTimeout(timer);
  }
};

/* ------------------------------- Zoom ------------------------------- */

const getZoomToken = async () => {
  const { accountId, clientId, clientSecret } = zoomConfig();
  const basic = Buffer.from(`${clientId}:${clientSecret}`).toString('base64');
  const url = `https://zoom.us/oauth/token?grant_type=account_credentials&account_id=${encodeURIComponent(accountId)}`;

  const body = await fetchJson(url, {
    method: 'POST',
    headers: { Authorization: `Basic ${basic}`, 'Content-Type': 'application/x-www-form-urlencoded' }
  });

  if (!body.access_token) throw new Error('Zoom did not return an access token');
  return body.access_token;
};

const createZoomMeeting = async ({ topic, startsAt, durationMinutes, timezone }) => {
  const token = await getZoomToken();

  const body = await fetchJson('https://api.zoom.us/v2/users/me/meetings', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      topic,
      type: 2, // scheduled meeting
      start_time: new Date(startsAt).toISOString().replace('.000', ''),
      duration: Number(durationMinutes) || 30,
      timezone: timezone || 'Asia/Kolkata',
      settings: {
        join_before_host: true,
        waiting_room: true,
        approval_type: 2,
        audio: 'both',
        auto_recording: 'none'
      }
    })
  });

  if (!body.join_url) throw new Error('Zoom did not return a join URL');

  return {
    provider: 'zoom',
    meetingLink: body.join_url,
    meetingId: String(body.id || ''),
    meetingPasscode: body.password || '',
    raw: { topic: body.topic, startTime: body.start_time }
  };
};

const deleteZoomMeeting = async (meetingId) => {
  const token = await getZoomToken();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    await fetch(`https://api.zoom.us/v2/meetings/${encodeURIComponent(meetingId)}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token}` },
      signal: controller.signal
    });
  } finally {
    clearTimeout(timer);
  }
};

/* ---------------------------- Google Meet ---------------------------- */

const getGoogleAccessToken = async () => {
  const { clientId, clientSecret, refreshToken } = googleConfig();
  const body = await fetchJson('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: clientId,
      client_secret: clientSecret,
      refresh_token: refreshToken,
      grant_type: 'refresh_token'
    }).toString()
  });

  if (!body.access_token) throw new Error('Google did not return an access token');
  return body.access_token;
};

const createGoogleMeet = async ({ topic, description, startsAt, durationMinutes, timezone, attendees = [] }) => {
  const token = await getGoogleAccessToken();
  const { calendarId } = googleConfig();

  const start = new Date(startsAt);
  const end = new Date(start.getTime() + (Number(durationMinutes) || 30) * 60000);
  const tz = timezone || 'Asia/Kolkata';

  const body = await fetchJson(
    `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(
      calendarId
    )}/events?conferenceDataVersion=1&sendUpdates=none`,
    {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        summary: topic,
        description: description || '',
        start: { dateTime: start.toISOString(), timeZone: tz },
        end: { dateTime: end.toISOString(), timeZone: tz },
        attendees: attendees.filter(Boolean).map((email) => ({ email })),
        conferenceData: {
          createRequest: {
            requestId: crypto.randomUUID(),
            conferenceSolutionKey: { type: 'hangoutsMeet' }
          }
        }
      })
    }
  );

  const link =
    body.hangoutLink ||
    (body.conferenceData?.entryPoints || []).find((p) => p.entryPointType === 'video')?.uri ||
    '';

  if (!link) throw new Error('Google did not return a Meet link');

  return {
    provider: 'google_meet',
    meetingLink: link,
    meetingId: body.id || '',
    meetingPasscode: '',
    raw: { eventId: body.id, htmlLink: body.htmlLink }
  };
};

const deleteGoogleMeet = async (eventId) => {
  const token = await getGoogleAccessToken();
  const { calendarId } = googleConfig();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    await fetch(
      `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calendarId)}/events/${encodeURIComponent(
        eventId
      )}`,
      { method: 'DELETE', headers: { Authorization: `Bearer ${token}` }, signal: controller.signal }
    );
  } finally {
    clearTimeout(timer);
  }
};

/* ------------------------------- Jitsi ------------------------------- */

const createJitsiMeeting = (seed) => {
  const room = `placement-portal-${String(seed || 'interview')
    .replace(/[^a-zA-Z0-9]/g, '')
    .slice(-8)}-${Math.random().toString(36).slice(2, 8)}`;
  return {
    provider: 'jitsi',
    meetingLink: `${jitsiBase()}/${room}`,
    meetingId: room,
    meetingPasscode: ''
  };
};

/* ------------------------------ public ------------------------------ */

/**
 * createMeeting({ provider, seed, topic, startsAt, durationMinutes, timezone, description, attendees })
 * → { ok, provider, meetingLink, meetingId, meetingPasscode, error }
 */
const createMeeting = async (options = {}) => {
  const provider = String(options.provider || availability().defaultProvider || 'jitsi').toLowerCase();

  try {
    if (provider === 'zoom') {
      if (!isZoomConfigured()) {
        return {
          ok: false,
          provider,
          error:
            'Zoom is not configured on the server. Set ZOOM_ACCOUNT_ID, ZOOM_CLIENT_ID and ZOOM_CLIENT_SECRET, or paste a meeting link.'
        };
      }
      const meeting = await createZoomMeeting(options);
      return { ok: true, ...meeting };
    }

    if (provider === 'google_meet') {
      if (!isGoogleConfigured()) {
        return {
          ok: false,
          provider,
          error:
            'Google Meet is not configured on the server. Set GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET and GOOGLE_REFRESH_TOKEN, or paste a meeting link.'
        };
      }
      const meeting = await createGoogleMeet(options);
      return { ok: true, ...meeting };
    }

    if (provider === 'jitsi') {
      return { ok: true, ...createJitsiMeeting(options.seed) };
    }

    return { ok: false, provider, error: 'Choose a provider or paste a meeting link' };
  } catch (err) {
    return { ok: false, provider, error: `${provider} error: ${err.message}` };
  }
};

/** Best effort cancellation of the remote meeting */
const cancelMeeting = async ({ provider, meetingId }) => {
  try {
    if (provider === 'zoom' && meetingId && isZoomConfigured()) {
      await deleteZoomMeeting(meetingId);
      return true;
    }
    if (provider === 'google_meet' && meetingId && isGoogleConfigured()) {
      await deleteGoogleMeet(meetingId);
      return true;
    }
  } catch (err) {
    console.warn('meeting cancel failed:', err.message);
  }
  return false;
};

/** Guess the provider from a pasted URL */
const detectProvider = (link = '') => {
  if (/zoom\.us/i.test(link)) return 'zoom';
  if (/meet\.google\.com/i.test(link)) return 'google_meet';
  if (/meet\.jit\.si/i.test(link)) return 'jitsi';
  if (/teams\.(microsoft|live)\.com/i.test(link)) return 'custom';
  return link ? 'custom' : 'none';
};

module.exports = {
  availability,
  createMeeting,
  cancelMeeting,
  detectProvider,
  isZoomConfigured,
  isGoogleConfigured
};
