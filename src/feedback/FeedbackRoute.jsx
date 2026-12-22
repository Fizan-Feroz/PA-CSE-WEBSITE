import React, { Suspense, lazy } from 'react';

const PublicFeedbackPage = lazy(() => import('./PublicFeedbackPage.jsx'));

// /feedback/<id>: a stakeholder feedback form anyone with the link can answer.
export default function FeedbackRoute({ formId }) {
  return (
    <Suspense fallback={<p className="font-tech p-6 text-center font-bold uppercase tracking-widest">Loading the form...</p>}>
      <PublicFeedbackPage formId={formId} />
    </Suspense>
  );
}
