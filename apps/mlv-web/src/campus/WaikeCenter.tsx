import { useEffect, useState } from 'react';
import { consumeWaikeContract } from '@3k-mlv/campus';
import {
  LOCAL_MLV_CAMPUS_NAV_TRACK_SESSION_KEY,
  parseCatalogTrackIdFromHash,
  resolveCampusWaikeCatalogTrackId,
} from '@3k-mlv/campus/track-navigation';
import { readReturnContext } from '../world/ReturnContext';
import { returnSceneHash } from '../world/handoffRoutes.mjs';
import WaikeLearningPanel from './WaikeLearningPanel';
import WaikeConnectedWorkspace from './WaikeConnectedWorkspace';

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

function hashQueryParams(): URLSearchParams {
  if (typeof window === 'undefined') return new URLSearchParams();
  const hash = window.location.hash || '';
  const queryIndex = hash.indexOf('?');
  if (queryIndex < 0) return new URLSearchParams();
  return new URLSearchParams(hash.slice(queryIndex + 1));
}

function campusSlugFromHash(): string | null {
  return hashQueryParams().get('campus');
}

function navigationTrackFromSession(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    const track = sessionStorage.getItem(LOCAL_MLV_CAMPUS_NAV_TRACK_SESSION_KEY);
    if (track && /^[A-Z0-9_]{3,64}$/.test(track)) return track;
  } catch {
    /* ignore */
  }
  return null;
}

function catalogTrackFromNavigation(): string {
  const hash = typeof window !== 'undefined' ? window.location.hash : '';
  return resolveCampusWaikeCatalogTrackId({
    hashTrackId: parseCatalogTrackIdFromHash(hash),
    roomCatalogTrackId: navigationTrackFromSession(),
  });
}

type Props = {
  suggestedLearnerId?: string;
  campusSlug?: string | null;
  onProtectedScore?: (score: string | null) => void;
};

export default function WaikeCenter({ suggestedLearnerId = '', campusSlug, onProtectedScore }: Props) {
  const contract = consumeWaikeContract(null);
  const returnHref = returnSceneHash(readReturnContext());
  const [surfaceId, setSurfaceId] = useState(() => academicSurfaceFromHash());
  const [catalogTrackId, setCatalogTrackId] = useState(() => catalogTrackFromNavigation());
  useEffect(() => {
    const sync = () => {
      setSurfaceId(academicSurfaceFromHash());
      setCatalogTrackId(catalogTrackFromNavigation());
    };
    window.addEventListener('hashchange', sync);
    return () => window.removeEventListener('hashchange', sync);
  }, []);
  const resolvedCampus = campusSlug || campusSlugFromHash();
  const connected = Boolean(import.meta.env.VITE_WAIKE_HUB_URL);

  return (
    <section aria-label="WAIKE Academic Center">
      <h2>WAIKE Academic Center</h2>
      <p className="mlv-kicker">
        Campus consumes the WAIKE contract. It does not duplicate LMS data.
        {connected || contract.bound ? '' : ` ${contract.reason}.`}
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
      {connected ? <WaikeConnectedWorkspace returnHref={returnHref} surfaceActive={Boolean(surfaceId)}
        preferredTrack={surfaceId ? parseCatalogTrackIdFromHash(window.location.hash) : null} /> : <WaikeLearningPanel
        campusSlug={resolvedCampus}
        catalogTrackId={catalogTrackId}
        suggestedLearnerId={suggestedLearnerId}
        returnHref={returnHref}
        surfaceId={surfaceId}
        onProtectedScore={onProtectedScore}
      />}
      <p><a href={returnHref}>Return to the saved world location</a></p>
    </section>
  );
}
