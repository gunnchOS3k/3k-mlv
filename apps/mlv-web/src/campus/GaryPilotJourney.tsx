import { openJourney } from './campusNotebook.mjs';
import { useMemo, useState } from 'react';
import {
  GARY_PILOT_STEPS,
  createGaryPilotJourney,
  garyPilotJourneyProgress,
  garyTaskPrompt,
  playGaryPilotStep,
  resumeGaryPilotJourney,
  PLAYABLE_ACCEPTANCE_NOTE,
} from '@3k-mlv/campus';

const STORAGE_KEY = 'mlv.gary.pilot.journey.v1';

export default function GaryPilotJourney({
  learnerId,
  onRoomFocus,
}: {
  learnerId: string;
  onRoomFocus?: (roomKey: string | null) => void;
}) {
  const [notebook] = useState(() => openJourney(learnerId, STORAGE_KEY, createGaryPilotJourney, playGaryPilotStep, resumeGaryPilotJourney));
  const [journey, setJourney] = useState(notebook.current);
  const [message, setMessage] = useState(notebook.error);
  const [learnerInput, setLearnerInput] = useState(notebook.draft);
  const privateArtifactId = notebook.artifact();
  const progress = useMemo(() => garyPilotJourneyProgress(journey), [journey]);
  const next = progress.next_step as { id: string; title: string; room_key: string } | null;
  const prompt = next ? garyTaskPrompt(next.id) : null;

  function runNext() {
    if (!next) return;
    const result = notebook.record(next.id, learnerInput);
    if (!result.ok || !result.journey) {
      setMessage(result.reason || 'step_failed');
      return;
    }
    setJourney(result.journey);
    onRoomFocus?.(result.active_room_key || next.room_key);
    setLearnerInput('');
    const waike = result.waike_surface ? ` · WAIKE #/mlv/academic/${result.waike_surface}` : '';
    setMessage(
      result.complete
        ? `Pilot journey complete. Private drafts retained. Return Home available.${waike}`
        : `Completed in room ${result.active_room_key}: ${next.title}${waike}`,
    );
  }

  function resume() {
    const result = notebook.record('@resume', learnerInput);
    if (!result.ok || !result.journey) {
      setMessage(result.reason || 'resume_failed');
      return;
    }
    setJourney(result.journey);
    setMessage('Resumed saved Gary pilot journey (offline-capable).');
  }

  function reset() {
    const reason = notebook.reset();
    if (reason) { setMessage(reason); return; }
    setJourney(notebook.current());
    setLearnerInput('');
    onRoomFocus?.(null);
    setMessage('Local practice reset.');
  }

  return (
    <section className="mlv-gary-journey" aria-label="Gary pilot learner journey" data-representation-state="planning_concept" data-playable="true">
      <h2>Gary pilot journey (playable)</h2>
      <p className="mlv-kicker">{PLAYABLE_ACCEPTANCE_NOTE}</p>
      <p className="mlv-kicker">
        Planning concept — not a physical campus. Device help → lab → private portfolio → showcase → save → resume / Home.
      </p>
      <p>
        Progress {progress.done}/{progress.total}
        {next ? ` · next: ${next.title} @ ${next.room_key}` : ' · complete'}
      </p>
      {privateArtifactId && (
        <p className="mlv-kicker" data-testid="gary-private-artifact">
          Private Home/Gallery artifact id={privateArtifactId} (unpublished)
        </p>
      )}
      <ol>
        {GARY_PILOT_STEPS.map((step) => (
          <li key={step.id} data-room-key={step.room_key} data-complete={journey.completed_step_ids?.includes(step.id) ? 'true' : 'false'}>
            {journey.completed_step_ids?.includes(step.id) ? '✓' : '○'} {step.title}
            <span className="mlv-kicker"> ({step.room_key})</span>
          </li>
        ))}
      </ol>
      {prompt && next && (
        <label>
          {prompt.prompt}
          <textarea
            value={learnerInput}
            onChange={(e) => { setLearnerInput(e.target.value); setMessage(''); }}
            rows={3}
            aria-label={`Gary task input for ${next.id}`}
            data-testid="gary-learner-input"
          />
        </label>
      )}
      <p className="mlv-kicker">Practice is stored on this browser, in this tab only for a test identity. Use fictional details on a shared device. WAIKE enrollment and grades are separate.</p>
      {next && <button type="button" onClick={()=>setMessage(notebook.saveDraft(learnerInput) || 'Draft saved on this browser.')}>Save practice draft</button>}
      <div className="mlv-toolbar" role="group" aria-label="Gary journey actions">
        <button type="button" onClick={runNext} disabled={progress.complete || !prompt}>
          Complete room task
        </button>
        {prompt && (
          <button
            type="button"
            onClick={() => { window.location.hash = `#/mlv/academic/${prompt.waike_surface}`; }}
          >
            Open WAIKE {prompt.waike_surface}
          </button>
        )}
        <button type="button" onClick={resume} disabled={!journey.saved}>
          Resume saved
        </button>
        <button
          type="button"
          onClick={() => { window.location.hash = '#/mlv/home'; }}
          disabled={!journey.returned_home && !progress.complete}
        >
          Return Home
        </button>
        <button type="button" onClick={reset}>
          Reset journey
        </button>
      </div>
      {message && <p className="mlv-kicker" role="status">{message}</p>}
    </section>
  );
}
