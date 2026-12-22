// Event registration: individual students register for real department events that faculty
// opened for registration; faculty, the HOD and coordinators see the lists, mark attendance,
// export CSV and print participation certificates. Student names and USNs stay on this server:
// no public route returns them and none of it is sent to an AI model.
import { eventRange } from '../../shared/events.js';
import { todayIso } from '../../shared/notices.js';
import { safeRecordActivity } from '../lib/activity.mjs';
import { overlayPublishedContent } from '../lib/pipeline.mjs';
import { createRegistrationStore } from '../lib/registrations.mjs';
import { errorResponse, handleHandlerError, jsonResponse, parseJsonBody, SECURITY_HEADERS } from './http.mjs';

const PREFIX = '/api/registrations';
const EVENT_ID_PATTERN = /^[\w.-]{1,100}$/;
const MAX_ATTENDANCE_USNS = 2000;
const TIME_ZONE = 'Asia/Kolkata';

const studentActor = (usn) => `student:${usn.toLowerCase()}`;

export function registrationState(event) {
  return event?.registration === 'open' || event?.registration === 'closed' ? event.registration : '';
}

export function eventCapacity(event) {
  return Number.isInteger(event?.capacity) && event.capacity > 0 ? event.capacity : null;
}

function neutraliseCsvCell(value) {
  const raw = value === null || value === undefined ? '' : String(value);
  const safe = /^[=+\-@\t\r]/.test(raw) || /^\s+[=+\-@]/.test(raw) ? `'${raw}` : raw;
  return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

function readEventId(value) {
  const id = typeof value === 'string' ? value.trim() : '';
  return EVENT_ID_PATTERN.test(id) ? id : '';
}

const EMPTY_EVENT = { title: '', date: '', startDate: '', endDate: '', venue: '', type: '' };

export function createRegistrationsHandler({
  auth,
  studentAuth,
  store,
  students,
  activity = null,
  pipeline,
  baseContent,
  now = () => Date.now(),
  registrations: customRegistrations
} = {}) {
  const registrations = customRegistrations || createRegistrationStore({ dataDir: store?.dataDir, now });

  const today = () => todayIso(new Date(now()), TIME_ZONE);

  async function publishedContent() {
    const published = pipeline ? await pipeline.getPublishedContent() : { collections: {} };
    return overlayPublishedContent(baseContent || {}, published.collections);
  }

  function eventsOf(content) {
    return Array.isArray(content.events) ? content.events.filter((e) => e && typeof e.id === 'string') : [];
  }

  async function loadEvents() {
    return eventsOf(await publishedContent());
  }

  function eventSummary(event) {
    const range = eventRange(event);
    return {
      eventId: event.id,
      title: String(event.title || ''),
      date: String(event.date || ''),
      startDate: range?.start || '',
      endDate: range?.end || '',
      venue: String(event.venue || ''),
      type: String(event.type || '')
    };
  }

  // Registering and cancelling end once the start day has passed (India time).
  // An event whose date cannot be read never takes registrations.
  function hasStarted(event) {
    const range = eventRange(event);
    return !range || today() > range.start;
  }

  function studentDirectory() {
    return new Map(students.listStudents(null).map((s) => [s.usn, s]));
  }

  function withStudent(row, directory) {
    const student = directory.get(row.usn);
    return {
      usn: row.usn,
      name: student?.name || '',
      section: student?.section || '',
      registeredAt: row.registeredAt,
      attended: row.attended
    };
  }

  function certificateCollege(content) {
    const info = content.collegeInfo || {};
    return { name: String(info.name || ''), department: String(info.department || '') };
  }

  // --- Student routes ---

  async function studentEvents(request) {
    const student = await studentAuth(request);
    const events = await loadEvents();
    const counts = registrations.counts();
    const mineRows = registrations.listForStudent(student.usn);
    const mine = new Set(mineRows.map((row) => row.eventId));

    const open = events
      .filter((event) => registrationState(event) === 'open' && !hasStarted(event))
      .map((event) => {
        const capacity = eventCapacity(event);
        const registered = counts[event.id]?.registered || 0;
        return {
          ...eventSummary(event),
          capacity,
          spotsLeft: capacity === null ? null : Math.max(capacity - registered, 0),
          registered: mine.has(event.id)
        };
      });

    const byId = new Map(events.map((event) => [event.id, event]));
    const myRegistrations = mineRows.map((row) => {
      const event = byId.get(row.eventId);
      return {
        ...(event ? eventSummary(event) : { eventId: row.eventId, ...EMPTY_EVENT }),
        registeredAt: row.registeredAt,
        attended: row.attended,
        canCancel: Boolean(event) && !row.attended && !hasStarted(event)
      };
    });

    return jsonResponse({ events: open, mine: myRegistrations });
  }

  async function studentRegister(request) {
    const student = await studentAuth(request);
    const body = await parseJsonBody(request, 2 * 1024);
    const eventId = readEventId(body.eventId);
    if (!eventId) return errorResponse(400, 'eventId is required.');
    const event = (await loadEvents()).find((e) => e.id === eventId);
    if (!event) return errorResponse(404, 'Event not found.');
    if (registrationState(event) !== 'open') return errorResponse(409, 'Registration is not open for this event.');
    if (hasStarted(event)) {
      return errorResponse(409, 'This event has already started, so registration is closed.', 'EVENT_STARTED');
    }

    const result = registrations.register({ eventId, usn: student.usn, capacity: eventCapacity(event) });
    if (!result.ok && result.reason === 'duplicate') {
      return errorResponse(409, 'You are already registered for this event.', 'ALREADY_REGISTERED');
    }
    if (!result.ok) return errorResponse(409, 'This event is full.', 'EVENT_FULL');
    safeRecordActivity(activity, {
      actor: studentActor(student.usn),
      action: 'event.register',
      target: `event:${eventId}`
    });
    return jsonResponse({ ok: true, registration: { eventId, registeredAt: result.registration.registeredAt } });
  }

  async function studentCancel(request) {
    const student = await studentAuth(request);
    const body = await parseJsonBody(request, 2 * 1024);
    const eventId = readEventId(body.eventId);
    if (!eventId) return errorResponse(400, 'eventId is required.');
    const event = (await loadEvents()).find((e) => e.id === eventId);
    if (event && hasStarted(event)) {
      return errorResponse(409, 'This event has already started, so the registration cannot be cancelled.', 'EVENT_STARTED');
    }
    const result = registrations.cancel({ eventId, usn: student.usn });
    if (!result.ok && result.reason === 'not_registered') {
      return errorResponse(404, 'You are not registered for this event.');
    }
    if (!result.ok) return errorResponse(409, 'Attendance is already marked for this event.');
    safeRecordActivity(activity, {
      actor: studentActor(student.usn),
      action: 'event.cancel',
      target: `event:${eventId}`
    });
    return jsonResponse({ ok: true });
  }

  async function studentCertificate(request) {
    const student = await studentAuth(request);
    const eventId = readEventId(new URL(request.url).searchParams.get('eventId'));
    if (!eventId) return errorResponse(400, 'eventId is required.');
    const row = registrations.get(eventId, student.usn);
    if (!row?.attended) return errorResponse(404, 'No attendance is marked for you at this event.');
    const content = await publishedContent();
    const event = eventsOf(content).find((e) => e.id === eventId);
    if (!event) return errorResponse(404, 'Event not found.');
    return jsonResponse({
      college: certificateCollege(content),
      event: eventSummary(event),
      certificates: [{ name: student.name, usn: student.usn }]
    });
  }

  // --- Staff routes (faculty, HOD and coordinators) ---

  async function summary(request) {
    await auth(request);
    const events = await loadEvents();
    const counts = registrations.counts();
    const known = new Set(events.map((e) => e.id));
    const list = events
      .filter((event) => registrationState(event) || counts[event.id])
      .map((event) => ({
        eventId: event.id,
        title: String(event.title || ''),
        registered: counts[event.id]?.registered || 0,
        attended: counts[event.id]?.attended || 0
      }));
    // Registrations for an event that was later removed still count.
    for (const [eventId, count] of Object.entries(counts)) {
      if (!known.has(eventId)) {
        list.push({ eventId, title: '', registered: count.registered, attended: count.attended });
      }
    }
    return jsonResponse({ events: list });
  }

  async function findStaffEvent(request) {
    const eventId = readEventId(new URL(request.url).searchParams.get('eventId'));
    if (!eventId) return { error: errorResponse(400, 'eventId is required.') };
    const content = await publishedContent();
    const event = eventsOf(content).find((e) => e.id === eventId) || null;
    const rows = registrations.listForEvent(eventId);
    if (!event && rows.length === 0) return { error: errorResponse(404, 'Event not found.') };
    return { eventId, event, rows, content };
  }

  function staffEventInfo(eventId, event) {
    if (!event) return { eventId, ...EMPTY_EVENT, registration: '', capacity: null };
    return { ...eventSummary(event), registration: registrationState(event), capacity: eventCapacity(event) };
  }

  async function eventList(request) {
    await auth(request);
    const found = await findStaffEvent(request);
    if (found.error) return found.error;
    const directory = studentDirectory();
    return jsonResponse({
      event: staffEventInfo(found.eventId, found.event),
      registrations: found.rows.map((row) => withStudent(row, directory))
    });
  }

  async function exportCsv(request) {
    const caller = await auth(request);
    const found = await findStaffEvent(request);
    if (found.error) return found.error;
    const directory = studentDirectory();
    const lines = [['USN', 'Name', 'Section', 'Registered at', 'Attended'].map(neutraliseCsvCell).join(',')];
    for (const row of found.rows) {
      const item = withStudent(row, directory);
      lines.push(
        [item.usn, item.name, item.section, item.registeredAt, item.attended ? 'yes' : 'no']
          .map(neutraliseCsvCell)
          .join(',')
      );
    }
    safeRecordActivity(activity, {
      actor: caller.username,
      action: 'registration.export',
      target: `event:${found.eventId}`,
      detail: `${found.rows.length} registrations`
    });
    return new Response(`${lines.join('\r\n')}\r\n`, {
      status: 200,
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="registrations-${found.eventId}.csv"`,
        'Cache-Control': 'no-store',
        ...SECURITY_HEADERS
      }
    });
  }

  async function attendance(request) {
    const caller = await auth(request);
    const body = await parseJsonBody(request, 64 * 1024);
    const eventId = readEventId(body.eventId);
    if (!eventId) return errorResponse(400, 'eventId is required.');
    if (typeof body.attended !== 'boolean') return errorResponse(400, 'attended must be true or false.');
    if (!Array.isArray(body.usns) || body.usns.length === 0 || body.usns.length > MAX_ATTENDANCE_USNS) {
      return errorResponse(400, `usns must list 1 to ${MAX_ATTENDANCE_USNS} USNs.`);
    }
    const usns = [...new Set(body.usns.map((u) => (typeof u === 'string' ? u.trim().toUpperCase() : '')))];
    if (usns.some((u) => !/^[A-Z0-9]{1,20}$/.test(u))) return errorResponse(400, 'usns contains an invalid USN.');

    const { changed, unknown } = registrations.setAttendance({
      eventId,
      usns,
      attended: body.attended,
      by: caller.username
    });
    if (changed.length > 0) {
      safeRecordActivity(activity, {
        actor: caller.username,
        action: 'registration.attendance',
        target: `event:${eventId}`,
        detail: `${body.attended ? 'attended' : 'not attended'} (${changed.length}): ${changed.join(', ')}`.slice(0, 1000)
      });
    }
    return jsonResponse({ ok: true, changed: changed.length, unknown });
  }

  async function staffCertificates(request) {
    await auth(request);
    const found = await findStaffEvent(request);
    if (found.error) return found.error;
    if (!found.event) return errorResponse(404, 'Event not found.');
    const directory = studentDirectory();
    const certificates = found.rows
      .filter((row) => row.attended)
      .map((row) => withStudent(row, directory))
      .map(({ name, usn }) => ({ name, usn }));
    return jsonResponse({
      college: certificateCollege(found.content),
      event: eventSummary(found.event),
      certificates
    });
  }

  const routes = {
    events: ['GET', studentEvents],
    register: ['POST', studentRegister],
    cancel: ['POST', studentCancel],
    certificate: ['GET', studentCertificate],
    summary: ['GET', summary],
    event: ['GET', eventList],
    export: ['GET', exportCsv],
    attendance: ['POST', attendance],
    certificates: ['GET', staffCertificates]
  };

  return async function handleRegistrations(request) {
    const { pathname } = new URL(request.url);
    const name = pathname.startsWith(`${PREFIX}/`) ? pathname.slice(PREFIX.length + 1) : '';
    if (!Object.hasOwn(routes, name)) return errorResponse(404, 'API endpoint not found.');
    const [method, handler] = routes[name];
    const allowed = method === 'GET' ? ['GET', 'HEAD'] : [method];
    if (!allowed.includes(request.method)) return errorResponse(405, 'Method not allowed.');
    try {
      return await handler(request);
    } catch (err) {
      return handleHandlerError(err);
    }
  };
}
