// Tour state and steps for the faculty desk. Pure helpers, kept apart from the component so
// that FacultyTour.jsx only exports components.

// Remembered per username in this browser. Clearing site data shows the tour again.
const TOUR_KEY_PREFIX = 'pace_cse_faculty_tour_done:';

export function isTourDone(username) {
  if (!username) return true;
  try {
    return localStorage.getItem(`${TOUR_KEY_PREFIX}${username}`) === '1';
  } catch {
    return false;
  }
}

export function markTourDone(username) {
  if (!username) return;
  try {
    localStorage.setItem(`${TOUR_KEY_PREFIX}${username}`, '1');
  } catch {
    // Storage may be restricted; the tour simply shows again next time.
  }
}

// Four or five steps. Only sections the account can open are listed.
// `section` is the nav id the tour opens for that step (null keeps the current view).
export function buildTourSteps({ canSeeSiteContent }) {
  const steps = [
    {
      title: 'Welcome to the faculty desk',
      body: 'This takes about a minute. The sections on the left (tabs on a phone) are the ones your account can use.',
      section: null
    },
    {
      title: 'Updates',
      body: 'Chat with the assistant to draft changes and review proposals. Nothing goes public until it is approved.',
      section: 'updates'
    },
    {
      title: 'Announcements, events and gallery',
      body: 'Add or edit notices, events and photo albums. Each change waits for HOD approval. If you can approve it, a Publish now button appears.',
      section: 'announcements'
    }
  ];
  if (canSeeSiteContent) {
    steps.push({
      title: 'Site content',
      body: 'Edit the college details, labs, quick links and milestones on the public site. These changes also need HOD approval.',
      section: 'site-content'
    });
  }
  steps.push({
    title: 'My profile',
    body: 'Change your password and check your account details. Use Show tour in My profile to open this tour again.',
    section: 'profile'
  });
  return steps;
}
