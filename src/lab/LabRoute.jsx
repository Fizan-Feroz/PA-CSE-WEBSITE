import React, { Suspense, lazy } from 'react';

const LabPage = lazy(() => import('./LabPage.jsx'));

export default function LabRoute() {
  return (
    <Suspense fallback={<p className="font-tech p-6 text-center font-bold uppercase tracking-widest">Loading the lab...</p>}>
      <LabPage />
    </Suspense>
  );
}
