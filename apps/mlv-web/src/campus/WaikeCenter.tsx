import { useEffect, useState } from 'react';
import { consumeWaikeContract } from '@3k-mlv/campus';
import { readReturnContext } from '../world/ReturnContext';
import { returnSceneHash } from '../world/handoffRoutes.mjs';
import WaikeLearningPanel from './WaikeLearningPanel';

const LABELS: Record<string, string> = {
  today: 'Today',
  continue: 'Continue',
  courses: 'Courses',
  assignments: 'Assignments',
  grades: 'Grades / Feedback',
  calendar: 'Calendar',
  study: 'Study',
  ask_gunnchai: 'Ask gunnchAI',
};

function academicSurfaceFromHash(): string | null {
  if (typeof window === 'undefined') return null;
  const hash = window.location.hash.replace(/^#/, '');
  const path = hash.split('?')[0];
  const parts = path.split('/').filter(Boolean);
  if (parts[0] === 'mlv' && parts[1] === 'academic') return parts[2] || 'courses';
  return null;
}

function campusSlugFromHash(): string | null {
  if (typeof window === 'undefined') return null;
  const hash = window.location.hash || '';
  const queryIndex = hash.indexOf('?');
  if (queryIndex < 0) return null;
  return new URLSearchParams(hash.slice(queryIndex + 1)).get('campus');
}

type Props = {
  suggestedLearnerId?: string;
  campusSlug?: string | null;
};

export default function WaikeCenter({ suggestedLearnerId = '', campusSlug }: Props) {
  const contract = consumeWaikeContract(null);
  const returnHref = returnSceneHash(readReturnContext());
  const [surfaceId, setSurfaceId] = useState(() => academicSurfaceFromHash());
  useEffect(() => {
    const sync = () => setSurfaceId(academicSurfaceFromHash());
    window.addEventListener('hashchange', sync);
    return () => window.removeEventListener('hashchange', sync);
  }, []);
  const resolvedCampus = campusSlug || campusSlugFromHash();

  return (
    <section aria-label="WAIKE Academic Center">
      <h2>WAIKE Academic Center</h2>
      <p className="mlv-kicker">
        Campus consumes the WAIKE contract. It does not duplicate LMS data.
        {contract.bound ? '' : ` ${contract.reason}.`}
      </p>
      <div className="mlv-waike-bar">
        {Object.values(contract.surfaces).map((surface) => (
          <button
            key={surface.id}
            type="button"
            className="mlv-chip"
            aria-label={`Open WAIKE ${LABELS[surface.id] || surface.id}`}
            onClick={() => {
              const campus = resolvedCampus ? `?campus=${encodeURIComponent(resolvedCampus)}` : '';
              window.location.hash = `#/mlv/academic/${surface.id}${campus}`;
            }}
          >
            {LABELS[surface.id] || surface.id}
          </button>
        ))}
      </div>
      <WaikeLearningPanel
        campusSlug={resolvedCampus}
        suggestedLearnerId={suggestedLearnerId}
        returnHref={returnHref}
        surfaceId={surfaceId}
      />
      <p><a href={returnHref}>Return to the saved world location</a></p>
    </section>
  );
}
