import React, { Suspense, lazy } from 'react';

const FacultyConsole = lazy(() => import('./FacultyConsole.jsx'));

export default function FacultyRoute() {
  return (
    <Suspense
      fallback={
        <p className="font-tech p-6 text-center font-bold uppercase tracking-widest">
          Loading faculty desk...
        </p>
      }
    >
      <FacultyConsole />
    </Suspense>
  );
}
