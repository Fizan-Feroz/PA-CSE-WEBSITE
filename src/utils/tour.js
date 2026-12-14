// Remembers in this browser whether the first sign-in tour still has to be shown.
const TOUR_KEY = 'pace-cse-tour';

function readTourState() {
  try {
    return window.localStorage.getItem(TOUR_KEY);
  } catch {
    return null;
  }
}

function writeTourState(state) {
  try {
    window.localStorage.setItem(TOUR_KEY, state);
  } catch {
    // Storage can be blocked; the tour may then show again next visit.
  }
}

// True while a first-time user has started the tour and not closed it.
export function isTourPending() {
  return readTourState() === 'pending';
}

// Call on sign-in; returns true if this browser has not finished the tour.
export function startTourIfNew() {
  if (readTourState() === 'done') return false;
  writeTourState('pending');
  return true;
}

export function finishTour() {
  writeTourState('done');
}
