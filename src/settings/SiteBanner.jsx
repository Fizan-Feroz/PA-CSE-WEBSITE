import { useEffect } from 'react';
import { useDepartmentData } from '../context/DepartmentContextCore';
import { activeBanner, applyAccent } from './appearance';

const TONES = {
  info: 'bg-cobalt text-paper-50',
  notice: 'bg-saffron text-ink',
  warning: 'bg-danger text-paper-50'
};

/** Applies the HOD's accent colour and shows the dated banner, if any. Render once near the top of the page. */
export default function SiteBanner() {
  const { appearance } = useDepartmentData();

  useEffect(() => {
    applyAccent(appearance);
  }, [appearance]);

  const banner = activeBanner(appearance);
  if (!banner) return null;
  return (
    <div role="status" className={`border-b-2 border-ink px-4 py-2 text-center font-tech text-sm font-bold uppercase tracking-wider ${TONES[banner.tone] || TONES.info}`}>
      {banner.text}
    </div>
  );
}
