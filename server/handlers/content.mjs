import { noticesForViewer, todayIso } from '../../shared/notices.js';
import { PERMISSIONS, can } from '../../shared/permissions.js';
import { STUDENT_NAMES_APPROVED } from '../../shared/nba.js';
import { publicPeople } from '../../shared/nbaRecords.js';
import { semesterOfSection } from '../../shared/usn.js';
import { jsonResponse, errorResponse, handleHandlerError } from './http.mjs';

// Each viewer gets their own copy of the content, cut on the server:
// - staff: everything (when someone consented to the alumni list only for accounts.manage);
// - a signed-in student: live notices for everyone and for their own semester or section;
// - a visitor: live notices for everyone.
// Student names on achievements are withheld from visitors and students while publishing them is
// not approved (the same rule as publicPeople). "Today" is the college's day, whatever time zone
// the server runs in.
// viewer comes from the route table check; without it the handler works the viewer out itself.
export function createContentHandler({ pipeline, resolveViewer, now = () => Date.now() }) {
  function withoutConsent(alumni) {
    return alumni.map((entry) => {
      if (!entry || typeof entry !== 'object') return entry;
      const { consentAt: _consentAt, ...shown } = entry;
      return shown;
    });
  }

  function withoutHiddenNames(achievements) {
    return achievements.map((record) => {
      if (!record || typeof record !== 'object') return record;
      const people = publicPeople(record, STUDENT_NAMES_APPROVED);
      return people === String(record.people || '') ? record : { ...record, people };
    });
  }

  function contentFor(content, viewer) {
    // A staff member who must still change a temporary password is answered as a visitor.
    const staff = Boolean(viewer.account) && !viewer.account.mustChangePassword;
    const { notices, alumni, achievements } = content.collections;
    const collections = { ...content.collections };
    const student = viewer.student
      ? { section: viewer.student.section, semester: semesterOfSection(viewer.student.section) }
      : null;
    if (Array.isArray(notices)) {
      const today = todayIso(new Date(now()), 'Asia/Kolkata');
      collections.notices = noticesForViewer(notices, { today, student, staff });
    }
    if (Array.isArray(alumni) && !(staff && can(viewer.account, PERMISSIONS.MANAGE_ACCOUNTS))) {
      collections.alumni = withoutConsent(alumni);
    }
    if (Array.isArray(achievements) && !staff) {
      collections.achievements = withoutHiddenNames(achievements);
    }
    return { ...content, collections };
  }

  return async function handleContent(request, viewer) {
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      return errorResponse(405, 'Method not allowed.');
    }
    try {
      const who = viewer || (await resolveViewer(request));
      const content = await pipeline.getPublishedContent();
      // The answer depends on who asks, so no cache may hand one viewer's copy to another.
      return jsonResponse(contentFor(content, who), 200, { Vary: 'Authorization' });
    } catch (err) {
      return handleHandlerError(err);
    }
  };
}
