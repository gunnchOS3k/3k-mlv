import { useMemo } from 'react';
import sourcesDoc from '../../../../data/gallery/v1/institution_sources.json';
import {
  VICINITY_DESTINATIONS,
  beginnerPlaces,
  destinationById,
  destinationIdForScene,
  labelGalleryStop,
  unavailablePlaces,
  waikeConsoleHash,
} from './vicinityDestinations.mjs';

type HomePrivacy = {
  ok?: boolean;
  visiting_other_home?: boolean;
  private_score?: string | null;
  wardrobe?: { item_id?: string | null; label?: string } | null;
  private_creations_visible?: boolean;
};

type SourceRow = {
  institution?: string;
  source_url?: string;
  campus?: string;
};

type Props = {
  sceneId: string;
  campusSlug?: string | null;
  homePrivacy?: HomePrivacy | null;
  onNavigate: (sceneId: string) => void;
};

const SOURCES = ((sourcesDoc as { sources?: SourceRow[] }).sources || []) as SourceRow[];

export default function VicinityRoute({ sceneId, campusSlug, homePrivacy, onNavigate }: Props) {
  const destinationId = destinationIdForScene(sceneId) || null;
  const places = useMemo(() => beginnerPlaces(sceneId), [sceneId]);
  const unavailable = useMemo(() => unavailablePlaces(sceneId), [sceneId]);
  const sourcedStops = useMemo(
    () => SOURCES.map((source) => labelGalleryStop({
      id: source.institution,
      title: source.institution,
      source_url: source.source_url,
    })),
    [],
  );
  const waikeCampus = campusSlug || 'gary';

  return (
    <nav className="mlv-vicinity" aria-label="Home Campus Gallery routes" data-vicinity-route={destinationId || 'commons'}>
      <p className="mlv-vicinity__lead">You are in this world. Choose a destination here, or use H, C, and G.</p>
      <div className="mlv-vicinity__destinations" role="list">
        {VICINITY_DESTINATIONS.map((destination) => (
          <button
            key={destination.id}
            type="button"
            role="listitem"
            aria-label={`Go to ${destination.label}`}
            aria-current={destinationId === destination.id ? 'page' : undefined}
            aria-keyshortcuts={destination.shortcut.toUpperCase()}
            onClick={() => onNavigate(destination.entryScene)}
          >
            {destination.label}
          </button>
        ))}
        <button type="button" aria-label="Return to previous destination" onClick={() => window.history.back()}>
          Return
        </button>
      </div>
      {destinationId && (
        <p className="mlv-vicinity__blurb">{destinationById(destinationId)?.beginner}</p>
      )}
      <div className="mlv-vicinity__places" role="list" aria-label="Places in this destination">
        {places.map((item) => (
          <button
            key={item.id}
            type="button"
            role="listitem"
            aria-label={`Enter ${item.label}`}
            aria-current={item.sceneId === sceneId ? 'true' : undefined}
            onClick={() => onNavigate(item.sceneId)}
          >
            {item.label}
            {item.source_label ? <span className="mlv-vicinity__source"> {item.source_label}</span> : null}
          </button>
        ))}
      </div>
      {unavailable.map((item) => (
        <div key={item.id} className="mlv-vicinity__unavailable" role="status" data-unavailable={item.id}>
          <button type="button" disabled aria-label={`${item.label} unavailable`}>
            {item.label}
          </button>
          <span>{item.reason}</span>
        </div>
      ))}
      {destinationId === 'campus' && (
        <div className="mlv-vicinity__actions">
          <button
            type="button"
            aria-label="Open WAIKE console"
            onClick={() => { window.location.hash = waikeConsoleHash(waikeCampus, 'courses'); }}
          >
            Open WAIKE console
          </button>
          <button
            type="button"
            aria-label="Open WAIKE assignments"
            onClick={() => { window.location.hash = waikeConsoleHash(waikeCampus, 'assignments'); }}
          >
            Assignments
          </button>
        </div>
      )}
      {destinationId === 'gallery' && (
        <div className="mlv-vicinity__sources" aria-label="Gallery sources">
          {sourcedStops.map((stop) => (
            <p key={String(stop.id)}>
              {stop.title}
              {stop.sourced && stop.source_url ? (
                <>
                  {' '}
                  <a href={stop.source_url}>{stop.source_url}</a>
                </>
              ) : (
                <span> not sourced</span>
              )}
            </p>
          ))}
        </div>
      )}
      {destinationId === 'home' && homePrivacy?.ok && (
        <section
          aria-label="Home privacy"
          data-home-privacy={homePrivacy.visiting_other_home ? 'other' : 'own'}
        >
          {homePrivacy.visiting_other_home ? (
            <p>Private creations, wardrobe, and WAIKE grades from your account are not shown in this home.</p>
          ) : (
            <>
              <p>Your private home. Approved sharing stays separate from this record.</p>
              {homePrivacy.private_score ? <p>Private WAIKE score: {homePrivacy.private_score}</p> : null}
              {homePrivacy.wardrobe?.item_id ? (
                <p>
                  {homePrivacy.wardrobe.label} Record {homePrivacy.wardrobe.item_id}.
                </p>
              ) : null}
            </>
          )}
        </section>
      )}
      <p className="mlv-vicinity__advanced">
        Direct routes: {VICINITY_DESTINATIONS.map((destination) => destination.directHash).join(' · ')}
        {' · '}
        {waikeConsoleHash(waikeCampus, 'courses')}
      </p>
    </nav>
  );
}
