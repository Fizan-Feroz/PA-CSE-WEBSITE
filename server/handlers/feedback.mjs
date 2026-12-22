// Course exit surveys and stakeholder feedback.
//
// Faculty (HOD and faculty; coordinators get 403). Faculty see and manage their own forms, the HOD all.
//   GET    /api/feedback/forms                -> { forms: [summary] }
//   POST   /api/feedback/forms                body { kind, title, intro?, opensAt, closesAt,
//                                                   course-exit: courseCode, section, term, cos: [{ id, text }]
//                                                   stakeholder: audience, questions: [string] } -> { form }
//   GET    /api/feedback/forms/<id>           -> { form } (summary plus intro and cos or questions)
//   PATCH  /api/feedback/forms/<id>           same body as POST (kind may be left out); only before any answer
//   POST   /api/feedback/forms/<id>/close     -> { form }; closes early
//   DELETE /api/feedback/forms/<id>           -> { ok }; only with no answers
//   GET    /api/feedback/forms/<id>/results   -> { kind, visible, minResponses, responseCount, comments,
//                                                   cos: [{ id, text, average, count, distribution: {1,2,3} }]
//                                                   or questions: [{ text, average, count, distribution }] }
//          Ratings and comments stay empty (visible: false) until 5 answers or the form is closed.
// Students (student token):
//   GET    /api/feedback/student/forms        -> { forms: [{ id, title, courseCode, courseTitle, section, term,
//                                                   closesAt, intro, cos, answered }] } open surveys for their section
//   POST   /api/feedback/student/forms/<id>   body { ratings: { CO1: 1-3, ... }, comment? } -> { ok }; once per student
// Public (no sign-in), stakeholder forms only:
//   GET    /api/feedback/public/<id>          -> { form: { id, title, audience, status, opensAt, closesAt,
//                                                   and when open: intro, questions } }
//   POST   /api/feedback/public/<id>          body { ratings: [1-5 per question], comment?, website (honeypot) } -> { ok }
//
// Summary: { id, title, kind, courseCode, courseTitle, section, term, audience, opensAt, closesAt,
//            status: 'open'|'closed'|'upcoming', responseCount, owner, ownerName, editable }.
// Fields that do not apply to a kind are ''. Creating, closing and deleting forms goes to the
// activity log; answers never do.
import { can, PERMISSIONS } from '../../shared/permissions.js';
import { findCourse, semesterOfSection } from '../../shared/usn.js';
import { isCoordinator } from '../lib/accounts.mjs';
import { safeRecordActivity } from '../lib/activity.mjs';
import {
  createFeedbackStore,
  FeedbackError,
  formStatus,
  isFormId,
  MIN_RESPONSES_FOR_RESULTS,
  validateFormInput
} from '../lib/feedback.mjs';
import { hasForbiddenKeys } from '../lib/ops.mjs';
import { errorResponse, handleHandlerError, jsonResponse, parseJsonBody } from './http.mjs';

const HOUR_MS = 60 * 60 * 1000;
// Answers one public form may take in an hour, against scripted floods.
const DEFAULT_PUBLIC_HOURLY_CAP = 200;

function courseTitleOf(form) {
  if (form.kind !== 'course-exit') return '';
  return findCourse(semesterOfSection(form.section), form.courseCode)?.title || '';
}

function summary(form, today) {
  return {
    id: form.id,
    title: form.title,
    kind: form.kind,
    courseCode: form.courseCode,
    courseTitle: courseTitleOf(form),
    section: form.section,
    term: form.term,
    audience: form.audience,
    opensAt: form.opensAt,
    closesAt: form.closesAt,
    status: formStatus(form, today),
    responseCount: form.responseCount,
    owner: form.owner,
    ownerName: form.ownerName,
    editable: form.responseCount === 0 && !form.closedAt
  };
}

function detail(form, today) {
  const base = { ...summary(form, today), intro: form.intro, closedAt: form.closedAt, createdAt: form.createdAt };
  return form.kind === 'course-exit'
    ? { ...base, cos: form.items.map(({ id, text }) => ({ id, text })) }
    : { ...base, questions: form.items.map(({ text }) => text) };
}

export function createFeedbackHandler({
  auth,
  studentAuth,
  store,
  activity = null,
  now = () => Date.now(),
  feedback: customFeedback,
  publicHourlyCap = DEFAULT_PUBLIC_HOURLY_CAP
} = {}) {
  const feedback = customFeedback || createFeedbackStore({ dataDir: store?.dataDir || null, now });
  const publicTimes = new Map();

  function log(caller, action, form) {
    safeRecordActivity(activity, {
      actor: caller.username,
      action,
      target: `feedback:${form.id}`,
      detail: form.title.slice(0, 150)
    });
  }

  async function staff(request) {
    const caller = await auth(request);
    if (isCoordinator(caller)) throw new FeedbackError(403, 'Coordinators do not have access to feedback forms.');
    return caller;
  }

  const isHod = (caller) => can(caller, PERMISSIONS.MANAGE_ACCOUNTS);
  // Someone else's form reads as missing, so ids cannot be probed.
  const ownerCheck = (caller) => (form) => {
    if (!isHod(caller) && form.owner !== caller.username) throw new FeedbackError(404, 'Form not found.');
  };

  async function readBody(request, maxBytes) {
    const body = await parseJsonBody(request, maxBytes);
    if (hasForbiddenKeys(body)) throw new FeedbackError(400, 'Request contains forbidden property name.');
    return body;
  }

  function validated(kind, body) {
    const { value, error } = validateFormInput(kind, body);
    if (error) throw new FeedbackError(400, error);
    return value;
  }

  // Milliseconds to wait, or 0 (and the attempt is counted) when under the cap.
  function publicWait(formId) {
    const at = now();
    const times = (publicTimes.get(formId) || []).filter((t) => at - t < HOUR_MS);
    if (times.length >= publicHourlyCap) {
      publicTimes.set(formId, times);
      return times[0] + HOUR_MS - at;
    }
    times.push(at);
    publicTimes.set(formId, times);
    if (publicTimes.size > 5000) publicTimes.delete(publicTimes.keys().next().value);
    return 0;
  }

  async function formsRoute(request, id, action) {
    const { method } = request;
    const caller = await staff(request);
    const today = feedback.today();
    const check = ownerCheck(caller);

    if (!id) {
      if (method === 'GET' || method === 'HEAD') {
        const forms = feedback.listForms(isHod(caller) ? null : caller.username);
        return jsonResponse({ forms: forms.map((form) => summary(form, today)) });
      }
      if (method === 'POST') {
        const body = await readBody(request, 32 * 1024);
        const value = validated(body.kind, body);
        const form = feedback.createForm(value, { owner: caller.username, ownerName: caller.name || '' });
        log(caller, 'feedback.create', form);
        return jsonResponse({ form: detail(form, today) }, 201);
      }
      return errorResponse(405, 'Method not allowed.');
    }
    if (!isFormId(id)) return errorResponse(404, 'Form not found.');

    if (!action) {
      if (method === 'GET' || method === 'HEAD') {
        const form = feedback.getForm(id);
        if (!form) return errorResponse(404, 'Form not found.');
        check(form);
        return jsonResponse({ form: detail(form, today) });
      }
      if (method === 'PATCH') {
        const body = await readBody(request, 32 * 1024);
        const current = feedback.getForm(id);
        if (!current) return errorResponse(404, 'Form not found.');
        check(current);
        const value = validated(body.kind || current.kind, body);
        const form = feedback.updateForm(id, value, check);
        return jsonResponse({ form: detail(form, today) });
      }
      if (method === 'DELETE') {
        const form = feedback.deleteForm(id, check);
        log(caller, 'feedback.delete', form);
        return jsonResponse({ ok: true });
      }
      return errorResponse(405, 'Method not allowed.');
    }

    if (action === 'close') {
      if (method !== 'POST') return errorResponse(405, 'Method not allowed.');
      const form = feedback.closeForm(id, check);
      log(caller, 'feedback.close', form);
      return jsonResponse({ form: detail(form, today) });
    }

    if (action === 'results') {
      if (method !== 'GET' && method !== 'HEAD') return errorResponse(405, 'Method not allowed.');
      const result = feedback.results(id);
      if (!result) return errorResponse(404, 'Form not found.');
      check(result.form);
      const { form, visible, items, comments } = result;
      const base = {
        id: form.id,
        kind: form.kind,
        title: form.title,
        status: formStatus(form, today),
        visible,
        minResponses: MIN_RESPONSES_FOR_RESULTS,
        responseCount: form.responseCount,
        comments
      };
      if (form.kind === 'course-exit') {
        return jsonResponse({
          ...base,
          courseCode: form.courseCode,
          courseTitle: courseTitleOf(form),
          section: form.section,
          term: form.term,
          cos: items.map((item) => ({
            id: item.id,
            text: item.text,
            average: item.average,
            count: item.count,
            distribution: item.distribution
          }))
        });
      }
      return jsonResponse({
        ...base,
        audience: form.audience,
        questions: items.map((item) => ({
          text: item.text,
          average: item.average,
          count: item.count,
          distribution: item.distribution
        }))
      });
    }
    return errorResponse(404, 'API endpoint not found.');
  }

  async function studentRoute(request, formId) {
    const { method } = request;
    const student = await studentAuth(request);
    if (!formId) {
      if (method !== 'GET' && method !== 'HEAD') return errorResponse(405, 'Method not allowed.');
      const forms = feedback.openSurveysFor(student.section, student.usn).map((form) => ({
        id: form.id,
        title: form.title,
        courseCode: form.courseCode,
        courseTitle: courseTitleOf(form),
        section: form.section,
        term: form.term,
        closesAt: form.closesAt,
        intro: form.intro,
        cos: form.items.map(({ id, text }) => ({ id, text })),
        answered: form.answered
      }));
      return jsonResponse({ forms });
    }
    if (method !== 'POST') return errorResponse(405, 'Method not allowed.');
    if (!isFormId(formId)) return errorResponse(404, 'Survey not found.');
    const body = await readBody(request, 8 * 1024);
    feedback.submitCourseExit(formId, student, { ratings: body.ratings, comment: body.comment });
    return jsonResponse({ ok: true });
  }

  async function publicRoute(request, id) {
    const { method } = request;
    const form = isFormId(id) ? feedback.getForm(id) : null;
    if (!form || form.kind !== 'stakeholder') return errorResponse(404, 'Form not found.');
    const status = formStatus(form, feedback.today());
    if (method === 'GET' || method === 'HEAD') {
      const pub = {
        id: form.id,
        title: form.title,
        audience: form.audience,
        status,
        opensAt: form.opensAt,
        closesAt: form.closesAt
      };
      if (status === 'open') {
        pub.intro = form.intro;
        pub.questions = form.items.map(({ text }) => text);
      }
      return jsonResponse({ form: pub });
    }
    if (method !== 'POST') return errorResponse(405, 'Method not allowed.');
    const body = await readBody(request, 16 * 1024);
    // Bots fill every field. Tell them it worked and keep nothing.
    if (typeof body.website === 'string' && body.website.trim()) return jsonResponse({ ok: true });
    if (status !== 'open') {
      return errorResponse(409, status === 'upcoming' ? `This form opens on ${form.opensAt}.` : 'This form is closed.');
    }
    const wait = publicWait(form.id);
    if (wait > 0) {
      return jsonResponse({ error: 'This form is getting too many answers right now. Try again later.' }, 429, {
        'Retry-After': String(Math.ceil(wait / 1000))
      });
    }
    feedback.submitStakeholder(form.id, { ratings: body.ratings, comment: body.comment });
    return jsonResponse({ ok: true });
  }

  async function handleFeedback(request) {
    const { pathname } = new URL(request.url);
    const segments = pathname.slice('/api/feedback'.length).split('/').filter(Boolean);
    const [area, a, b, c] = segments;
    try {
      if (area === 'forms' && c === undefined) return await formsRoute(request, a, b);
      if (area === 'student' && a === 'forms' && c === undefined) return await studentRoute(request, b);
      if (area === 'public' && a && b === undefined) return await publicRoute(request, a);
      return errorResponse(404, 'API endpoint not found.');
    } catch (err) {
      if (err instanceof FeedbackError) return errorResponse(err.status, err.message);
      return handleHandlerError(err);
    }
  }

  handleFeedback.close = () => feedback.close();
  return handleFeedback;
}
