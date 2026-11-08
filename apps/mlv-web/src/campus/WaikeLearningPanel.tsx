import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSurfaceFocus } from '../ui/focusSurface';
import {
  DEFAULT_LOCAL_MLV_LEARNING_BASE,
  LocalMlvLearningClient,
  createClearedProtectedLearnerUiState,
  renderSanitizedMarkdown,
  shouldRenderInstructorProtectedSurfaces,
  shouldRenderLearnerProtectedSurfaces,
} from '@3k-mlv/campus';
import {
  buildAcademicCampusHash,
  resolveCampusWaikeCatalogTrackId,
} from '@3k-mlv/campus/track-navigation';
const LOCAL_MLV_LEARNING_IDENTITY_MODE = 'development-only';

type PanelView = 'track' | 'lesson' | 'assignment' | 'review' | 'instructor';

type SessionRole = {
  learnerId: string;
  token: string | null;
};

type Props = {
  campusSlug?: string | null;
  catalogTrackId: string;
  suggestedLearnerId: string;
  returnHref: string;
  /** courses | assignments | study — opens the matching tab when possible */
  surfaceId?: string | null;
  /** Mirrors a server score into the signed-in home only. Cleared with protected learner state. */
  onProtectedScore?: (score: string | null) => void;
};

function campusFromHash(): string | null {
  if (typeof window === 'undefined') return null;
  const hash = window.location.hash || '';
  const queryIndex = hash.indexOf('?');
  if (queryIndex < 0) return null;
  const params = new URLSearchParams(hash.slice(queryIndex + 1));
  return params.get('campus');
}

function isoNow() {
  return new Date().toISOString();
}

export default function WaikeLearningPanel({
  campusSlug,
  catalogTrackId,
  suggestedLearnerId,
  returnHref,
  surfaceId,
  onProtectedScore,
}: Props) {
  const baseUrl = import.meta.env.VITE_LOCAL_MLV_LEARNING_URL || DEFAULT_LOCAL_MLV_LEARNING_BASE;
  const client = useMemo(() => new LocalMlvLearningClient(baseUrl), [baseUrl]);
  const resolvedCampus = campusSlug || campusFromHash() || 'gary';

  const [hostState, setHostState] = useState<'checking' | 'up' | 'down'>('checking');
  const [hostDetail, setHostDetail] = useState('');
  const [hostIdentityMode, setHostIdentityMode] = useState(LOCAL_MLV_LEARNING_IDENTITY_MODE);
  const [localSecret, setLocalSecret] = useState('');
  const [learnerAccountId, setLearnerAccountId] = useState('');
  const [learnerAccountSecret, setLearnerAccountSecret] = useState('');
  const [instructorAccountId, setInstructorAccountId] = useState('');
  const [instructorAccountSecret, setInstructorAccountSecret] = useState('');
  const [learnerSession, setLearnerSession] = useState<SessionRole>({ learnerId: suggestedLearnerId, token: null });
  const [instructorSession, setInstructorSession] = useState<SessionRole>({ learnerId: '', token: null });
  const [targetLearnerId, setTargetLearnerId] = useState(suggestedLearnerId);
  const [view, setView] = useState<PanelView>(() => (
    surfaceId === 'assignments' ? 'assignment' : 'track'
  ));
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const [catalog, setCatalog] = useState<{ lesson_ids: string[]; assignment_ids: string[] } | null>(null);
  const [selectedLessonId, setSelectedLessonId] = useState('');
  const [selectedAssignmentId, setSelectedAssignmentId] = useState('');
  const [lessonHtml, setLessonHtml] = useState('');
  const [assignmentHtml, setAssignmentHtml] = useState('');
  const [draft, setDraft] = useState('');
  const [, setProgress] = useState<Record<string, unknown> | null>(null);
  const [review, setReview] = useState<Record<string, unknown> | null>(null);
  const [gradebookRow, setGradebookRow] = useState<Record<string, unknown> | null>(null);
  const [instructorGradebook, setInstructorGradebook] = useState<Record<string, unknown> | null>(null);
  const [activeCatalogTrackId, setActiveCatalogTrackId] = useState(catalogTrackId);
  const [audit, setAudit] = useState<Record<string, unknown> | null>(null);
  const clearedUi = createClearedProtectedLearnerUiState();
  const [assessScore, setAssessScore] = useState(clearedUi.assessScore);
  const [assessNote, setAssessNote] = useState(clearedUi.assessNote);
  const [returnNote, setReturnNote] = useState(clearedUi.returnNote);
  const [feedbackNote, setFeedbackNote] = useState(clearedUi.feedbackNote);
  const [catalogLoaderTrackIds, setCatalogLoaderTrackIds] = useState<string[]>([]);
  const [enrolledCatalogTrackId, setEnrolledCatalogTrackId] = useState<string | null>(null);

  const surfaceRef = useRef<HTMLElement>(null);
  useSurfaceFocus(Boolean(surfaceId), surfaceRef);
  const catalogPathwayRows = useMemo(
    () => catalogLoaderTrackIds.map((catalogTrackId) => ({
      catalogTrackId,
      courseId: catalogTrackId,
    })),
    [catalogLoaderTrackIds],
  );

  const clearProtectedLearnerUi = useCallback(() => {
    const next = createClearedProtectedLearnerUiState();
    setCatalog(null);
    setSelectedLessonId('');
    setSelectedAssignmentId('');
    setLessonHtml('');
    setAssignmentHtml('');
    setDraft('');
    setProgress(null);
    setReview(null);
    setGradebookRow(null);
    setInstructorGradebook(null);
    setAudit(null);
    setAssessScore(next.assessScore);
    setAssessNote(next.assessNote);
    setReturnNote(next.returnNote);
    setFeedbackNote(next.feedbackNote);
    setEnrolledCatalogTrackId(null);
    setView('track');
  }, []);

  const clearProtectedInstructorUi = useCallback(() => {
    setInstructorGradebook(null);
    setAudit(null);
    const next = createClearedProtectedLearnerUiState();
    setAssessScore(next.assessScore);
    setAssessNote(next.assessNote);
    setReturnNote(next.returnNote);
    setFeedbackNote(next.feedbackNote);
  }, []);

  const learnerProtected = shouldRenderLearnerProtectedSurfaces(learnerSession);
  const instructorProtected = shouldRenderInstructorProtectedSurfaces(instructorSession);

  useEffect(() => {
    if (!onProtectedScore) return;
    if (!learnerProtected || !review || review.assessment_score == null || review.assessment_score === '') {
      onProtectedScore(null);
      return;
    }
    onProtectedScore(String(review.assessment_score));
  }, [learnerProtected, onProtectedScore, review]);

  useEffect(() => {
    setActiveCatalogTrackId(catalogTrackId);
  }, [catalogTrackId]);

  useEffect(() => {
    const id = learnerSession.learnerId?.trim();
    if (id) setTargetLearnerId(id);
  }, [learnerSession.learnerId]);

  const boundLearnerIdRef = useRef(learnerSession.learnerId);
  useEffect(() => {
    if (learnerSession.token && boundLearnerIdRef.current.trim() !== learnerSession.learnerId.trim()) {
      setLearnerSession((prev) => ({ ...prev, token: null }));
      clearProtectedLearnerUi();
      setError('Learner id changed while a session was active. Sign in again; prior protected records were cleared.');
    }
    boundLearnerIdRef.current = learnerSession.learnerId;
  }, [clearProtectedLearnerUi, learnerSession.learnerId, learnerSession.token]);

  const lessonId = selectedLessonId || catalog?.lesson_ids?.[0] || '';
  const assignmentId = selectedAssignmentId || catalog?.assignment_ids?.[0] || '';

  const showError = useCallback((res: { body?: { reason?: string; message?: string } }, prefix: string) => {
    const reason = res?.body?.reason || res?.body?.message || 'request_failed';
    setError(`${prefix}: ${reason}`);
  }, []);

  const beginStatusTransition = useCallback(() => {
    setStatus('');
    setError('');
  }, []);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const health = await client.health();
      if (cancelled) return;
      if (health.ok) {
        setHostState('up');
        setHostDetail('Local learning host is reachable.');
        const loaderIds = health.body?.catalog_loader_track_ids;
        if (Array.isArray(loaderIds)) {
          setCatalogLoaderTrackIds(loaderIds.filter((id): id is string => typeof id === 'string'));
        }
        if (typeof health.body?.identity_mode === 'string') {
          setHostIdentityMode(health.body.identity_mode);
        }
      } else {
        setHostState('down');
        setHostDetail('Local learning host is unavailable. Start `pnpm learning:local` and sign in again. Grades are not cached offline.');
      }
    })();
    return () => { cancelled = true; };
  }, [client]);

  const signOutLearner = useCallback(() => {
    const token = learnerSession.token;
    setLearnerSession((prev) => ({ ...prev, token: null }));
    clearProtectedLearnerUi();
    if (token) void client.signOut(token);
    setStatus('Learner signed out. Protected records cleared from this panel.');
  }, [clearProtectedLearnerUi, client, learnerSession.token]);

  const signOutInstructor = useCallback(() => {
    const token = instructorSession.token;
    setInstructorSession((prev) => ({ ...prev, token: null }));
    clearProtectedInstructorUi();
    if (token) void client.signOut(token);
    setStatus('Instructor signed out. Instructor desk data cleared from this panel.');
  }, [clearProtectedInstructorUi, client, instructorSession.token]);

  const boundLearnerAccountRef = useRef(learnerAccountId);
  useEffect(() => {
    if (hostIdentityMode !== 'server-account') return;
    if (learnerSession.token && boundLearnerAccountRef.current !== learnerAccountId) {
      const token = learnerSession.token;
      setLearnerSession((prev) => ({ ...prev, token: null }));
      clearProtectedLearnerUi();
      void client.signOut(token);
      setError('Account changed while a session was active. Sign in again; prior protected records were cleared.');
    }
    boundLearnerAccountRef.current = learnerAccountId;
  }, [clearProtectedLearnerUi, client, hostIdentityMode, learnerAccountId, learnerSession.token]);

  const signInRole = useCallback(async (role: 'learner' | 'instructor') => {
    setError('');
    setBusy(true);
    if (role === 'learner') {
      clearProtectedLearnerUi();
      setLearnerSession((prev) => ({ ...prev, token: null }));
    } else {
      clearProtectedInstructorUi();
      setInstructorSession((prev) => ({ ...prev, token: null }));
    }
    const learnerId = role === 'learner' ? learnerSession.learnerId : instructorSession.learnerId;
    const serverAccount = hostIdentityMode === 'server-account';
    const accountId = (role === 'learner' ? learnerAccountId : instructorAccountId).trim();
    const accountSecret = (role === 'learner' ? learnerAccountSecret : instructorAccountSecret).trim();
    if (serverAccount) {
      if (!accountId || !accountSecret) {
        setError('Server account id and account secret are required. A typed learner id is not ownership.');
        setBusy(false);
        return;
      }
    } else if (!learnerId?.trim()) {
      setError('Learner id is required.');
      setBusy(false);
      return;
    } else if (!localSecret.trim()) {
      setError('Local dev secret is required once per browser session (not stored on disk).');
      setBusy(false);
      return;
    }
    const previousToken = role === 'learner' ? learnerSession.token : instructorSession.token;
    if (previousToken) void client.signOut(previousToken);
    const signed = await client.signIn(serverAccount ? {
      accountId,
      accountSecret,
      campusSlug: role === 'learner' ? resolvedCampus : undefined,
      now: isoNow(),
    } : {
      learnerId: learnerId.trim(),
      localSecret: localSecret.trim(),
      campusSlug: role === 'learner' ? resolvedCampus : undefined,
      now: isoNow(),
    });
    setBusy(false);
    if (!signed.ok) {
      if (role === 'learner') {
        setLearnerSession((prev) => ({ ...prev, token: null }));
        clearProtectedLearnerUi();
      } else {
        setInstructorSession((prev) => ({ ...prev, token: null }));
        clearProtectedInstructorUi();
      }
      showError(signed, 'Sign-in failed');
      return;
    }
    const token = signed.body.token as string;
    if (role === 'learner') {
      setLearnerSession((prev) => ({ ...prev, token }));
      await client.walkMyWaike(token, { now: isoNow() });
      const enrolled = await client.enrollment(token);
      const effectiveTrack = resolveCampusWaikeCatalogTrackId({
        hashTrackId: catalogTrackId,
        enrolledCatalogTrackId: enrolled.ok
          ? (enrolled.body.track_enrollment as { catalog_track_id?: string } | null)?.catalog_track_id
          : null,
      });
      setActiveCatalogTrackId(effectiveTrack);
      setEnrolledCatalogTrackId(
        enrolled.ok
          ? (enrolled.body.track_enrollment as { catalog_track_id?: string } | null)?.catalog_track_id ?? effectiveTrack
          : effectiveTrack,
      );
      const track = await client.startTrack(token, { catalogTrackId: effectiveTrack, now: isoNow() });
      if (!track.ok) {
        showError(track, 'Track start failed');
        return;
      }
      const listed = await client.catalog(token);
      if (listed.ok) {
        const lessonIds = Array.isArray(listed.body.lesson_ids) ? listed.body.lesson_ids as string[] : [];
        const assignmentIds = Array.isArray(listed.body.assignment_ids) ? listed.body.assignment_ids as string[] : [];
        setCatalog({ lesson_ids: lessonIds, assignment_ids: assignmentIds });
        setSelectedLessonId((prev) => (prev && lessonIds.includes(prev) ? prev : (lessonIds[0] || '')));
        setSelectedAssignmentId((prev) => (prev && assignmentIds.includes(prev) ? prev : (assignmentIds[0] || '')));
      }
      const boundLearner = typeof signed.body.learner_id === 'string' ? signed.body.learner_id : '';
      setStatus(serverAccount
        ? `Learner signed in. Server learner ${boundLearner}. Typed learner ids are not ownership.`
        : 'Learner signed in. Session token is in memory only; restart the host and sign in again.');
    } else {
      setInstructorSession((prev) => ({ ...prev, token }));
      setStatus('Instructor signed in (in-memory token).');
    }
  }, [
    catalogTrackId,
    clearProtectedInstructorUi,
    clearProtectedLearnerUi,
    client,
    hostIdentityMode,
    instructorAccountId,
    instructorAccountSecret,
    instructorSession.learnerId,
    instructorSession.token,
    learnerAccountId,
    learnerAccountSecret,
    learnerSession.learnerId,
    learnerSession.token,
    localSecret,
    resolvedCampus,
    showError,
  ]);

  const selectCatalogPathway = useCallback(async (nextTrackId: string) => {
    setError('');
    setActiveCatalogTrackId(nextTrackId);
    if (typeof window !== 'undefined') {
      window.location.hash = buildAcademicCampusHash({
        surface: surfaceId === 'assignments' ? 'assignments' : 'courses',
        campus: resolvedCampus,
        catalogTrackId: nextTrackId,
      });
    }
    const token = learnerSession.token;
    if (!token) {
      setStatus(`Selected pathway ${nextTrackId}. Sign in as learner to load catalog from disk.`);
      return;
    }
    setBusy(true);
    const track = await client.startTrack(token, { catalogTrackId: nextTrackId, now: isoNow() });
    setBusy(false);
    if (!track.ok) {
      showError(track, 'Track start failed');
      if (track.body?.reason === 'enrollment_track_mismatch' && enrolledCatalogTrackId) {
        setError(
          `Track start failed: enrollment_track_mismatch. Server enrollment is ${enrolledCatalogTrackId}. `
          + 'Sign out and use a fresh local learner id to enroll a different pathway (development-only).',
        );
      }
      return;
    }
    setEnrolledCatalogTrackId(nextTrackId);
    const listed = await client.catalog(token);
    if (listed.ok) {
      const lessonIds = Array.isArray(listed.body.lesson_ids) ? listed.body.lesson_ids as string[] : [];
      const assignmentIds = Array.isArray(listed.body.assignment_ids) ? listed.body.assignment_ids as string[] : [];
      setCatalog({ lesson_ids: lessonIds, assignment_ids: assignmentIds });
      setSelectedLessonId(lessonIds[0] || '');
      setSelectedAssignmentId(assignmentIds[0] || '');
    } else {
      setCatalog({ lesson_ids: [], assignment_ids: [] });
    }
    setView('track');
    setStatus(`Opened enrolled pathway ${nextTrackId}.`);
  }, [
    clearProtectedLearnerUi,
    client,
    enrolledCatalogTrackId,
    learnerSession.token,
    resolvedCampus,
    showError,
    surfaceId,
  ]);

  const refreshAssignmentState = useCallback(async () => {
    const token = learnerSession.token;
    if (!token) return;
    const prog = await client.progress(token, assignmentId);
    if (prog.ok) {
      setProgress(prog.body.assignment_progress as Record<string, unknown>);
      const draftText = (prog.body.assignment_progress as { draft?: string })?.draft;
      if (typeof draftText === 'string') setDraft(draftText);
    }
    const rev = await client.learnerReview(token, assignmentId);
    if (rev.ok) setReview(rev.body as Record<string, unknown>);
    else setReview(null);
    const gb = await client.trackGradebook(token);
    if (gb.ok) {
      const row = (gb.body.gradebook_rows as Array<Record<string, unknown>> | undefined)
        ?.find((item) => item.assignment_id === assignmentId);
      setGradebookRow(row || null);
    }
  }, [assignmentId, client, learnerSession.token]);

  const openLesson = useCallback(async (lessonIdOverride?: string) => {
    setError('');
    const token = learnerSession.token;
    if (!token) {
      setError('Sign in as learner first.');
      return;
    }
    const resolvedLessonId = lessonIdOverride || lessonId;
    if (!resolvedLessonId) {
      setError('No lesson selected. Enrolled pathway catalog is empty or unavailable.');
      return;
    }
    setBusy(true);
    const lesson = await client.lessonBody(token, resolvedLessonId);
    setBusy(false);
    if (!lesson.ok) {
      showError(lesson, 'Lesson unavailable');
      return;
    }
    const rendered = renderSanitizedMarkdown(lesson.body.lesson_body as string);
    setLessonHtml(rendered.html);
    setView('lesson');
    setSelectedLessonId(resolvedLessonId);
    setStatus(`Opened lesson ${resolvedLessonId}.`);
  }, [client, learnerSession.token, lessonId, showError]);

  const openAssignment = useCallback(async (assignmentIdOverride?: string) => {
    setError('');
    const token = learnerSession.token;
    if (!token) {
      setError('Sign in as learner first.');
      return;
    }
    const resolvedAssignmentId = assignmentIdOverride || assignmentId;
    if (!resolvedAssignmentId) {
      setError('No assignment selected. Enrolled pathway catalog is empty or unavailable.');
      return;
    }
    setBusy(true);
    await client.startAssignment(token, { assignmentId: resolvedAssignmentId, now: isoNow() });
    const body = await client.assignmentBody(token, resolvedAssignmentId);
    if (!body.ok) {
      setBusy(false);
      showError(body, 'Assignment unavailable');
      return;
    }
    const rendered = renderSanitizedMarkdown(body.body.assignment_body as string);
    setAssignmentHtml(rendered.html);
    await refreshAssignmentState();
    setBusy(false);
    setSelectedAssignmentId(resolvedAssignmentId);
    setView('assignment');
    setStatus(`Opened assignment ${resolvedAssignmentId}.`);
  }, [assignmentId, client, learnerSession.token, refreshAssignmentState, showError]);

  const saveDraft = useCallback(async () => {
    const token = learnerSession.token;
    if (!token) return;
    beginStatusTransition();
    setBusy(true);
    const saved = await client.saveDraft(token, { assignmentId, draft, now: isoNow() });
    setBusy(false);
    if (!saved.ok) {
      showError(saved, 'Save failed');
      return;
    }
    setStatus('Draft saved.');
    await refreshAssignmentState();
  }, [assignmentId, beginStatusTransition, client, draft, learnerSession.token, refreshAssignmentState, showError]);

  const submitDraft = useCallback(async () => {
    const token = learnerSession.token;
    if (!token) return;
    beginStatusTransition();
    setBusy(true);
    let submitText = draft;
    if (!submitText.trim()) {
      const prog = await client.progress(token, assignmentId);
      if (prog.ok) {
        const serverDraft = (prog.body.assignment_progress as { draft?: string })?.draft;
        if (typeof serverDraft === 'string' && serverDraft.length > 0) submitText = serverDraft;
      }
    }
    const submitted = await client.submit(token, { assignmentId, draft: submitText, now: isoNow() });
    setBusy(false);
    if (!submitted.ok) {
      showError(submitted, 'Submit failed');
      return;
    }
    setStatus('Submission recorded.');
    await refreshAssignmentState();
    setView('review');
  }, [assignmentId, beginStatusTransition, client, draft, learnerSession.token, refreshAssignmentState, showError]);

  const runInstructorFeedback = useCallback(async () => {
    const token = instructorSession.token;
    if (!token) {
      setError('Sign in as instructor first.');
      return;
    }
    beginStatusTransition();
    setBusy(true);
    const res = await client.instructorFeedback(token, {
      targetLearnerId: targetLearnerId.trim(),
      assignmentId,
      feedback: feedbackNote,
      now: isoNow(),
    });
    setBusy(false);
    if (!res.ok) {
      showError(res, 'Instructor feedback failed');
      return;
    }
    setStatus('Instructor feedback recorded (required before return).');
    await loadInstructorGradebook();
  }, [assignmentId, beginStatusTransition, client, feedbackNote, instructorSession.token, showError, targetLearnerId]);

  const loadInstructorGradebook = useCallback(async () => {
    const token = instructorSession.token;
    if (!token) return;
    const gb = await client.trackGradebook(token, { targetLearnerId: targetLearnerId.trim() });
    if (gb.ok) {
      const row = (gb.body.gradebook_rows as Array<Record<string, unknown>> | undefined)
        ?.find((item) => item.assignment_id === assignmentId);
      setInstructorGradebook(row || gb.body as Record<string, unknown>);
    } else {
      showError(gb, 'Instructor gradebook view denied');
    }
  }, [assignmentId, client, instructorSession.token, showError, targetLearnerId]);

  const runInstructorReturn = useCallback(async () => {
    const token = instructorSession.token;
    if (!token) return;
    beginStatusTransition();
    setBusy(true);
    const res = await client.instructorReturn(token, {
      targetLearnerId: targetLearnerId.trim(),
      assignmentId,
      note: returnNote,
      now: isoNow(),
    });
    setBusy(false);
    if (!res.ok) {
      showError(res, 'Return failed');
      return;
    }
    setStatus('Assignment returned for revision.');
    await loadInstructorGradebook();
    void refreshAssignmentState();
  }, [assignmentId, beginStatusTransition, client, instructorSession.token, loadInstructorGradebook, refreshAssignmentState, returnNote, showError, targetLearnerId]);

  const runInstructorAssess = useCallback(async () => {
    const token = instructorSession.token;
    if (!token) return;
    beginStatusTransition();
    setBusy(true);
    const gb = await client.trackGradebook(token, { targetLearnerId: targetLearnerId.trim() });
    if (!gb.ok) {
      setBusy(false);
      showError(gb, 'Instructor gradebook refresh failed');
      return;
    }
    const row = (gb.body.gradebook_rows as Array<Record<string, unknown>> | undefined)
      ?.find((item) => item.assignment_id === assignmentId);
    const revisionId = (row?.submission as { revision_id?: string } | undefined)?.revision_id
      ?? (instructorGradebook?.submission as { revision_id?: string } | undefined)?.revision_id;
    if (!revisionId) {
      setBusy(false);
      setError('No current submission revision to assess. Load learner submission after resubmit.');
      return;
    }
    if (row) setInstructorGradebook(row);
    const res = await client.instructorAssessment(token, {
      targetLearnerId: targetLearnerId.trim(),
      assignmentId,
      score: Number(assessScore),
      note: assessNote,
      submission_revision_id: revisionId,
      now: isoNow(),
    });
    setBusy(false);
    if (!res.ok) {
      showError(res, 'Assessment failed');
      return;
    }
    setStatus('Assessment bound to current submission revision.');
    const auditRes = await client.instructorAudit(token, {
      targetLearnerId: targetLearnerId.trim(),
      assignmentId,
    });
    if (auditRes.ok) setAudit(auditRes.body as Record<string, unknown>);
    await loadInstructorGradebook();
    void refreshAssignmentState();
  }, [
    assessNote,
    assessScore,
    assignmentId,
    client,
    gradebookRow,
    instructorGradebook,
    instructorSession.token,
    loadInstructorGradebook,
    refreshAssignmentState,
    showError,
    targetLearnerId,
  ]);

  useEffect(() => {
    if (surfaceId === 'assignments' && learnerSession.token) void openAssignment();
    if ((surfaceId === 'courses' || surfaceId === 'study') && learnerSession.token) void openLesson();
  }, [learnerSession.token, openAssignment, openLesson, surfaceId]);

  return (
    <section ref={surfaceRef} className="mlv-waike-panel" aria-label="WAIKE learning console">
      <header className="mlv-waike-panel__header">
        <h3 tabIndex={-1} data-surface-heading>My WAIKE learning console</h3>
        <p className="mlv-kicker">
          Track {activeCatalogTrackId} on campus {resolvedCampus}. Identity mode {hostIdentityMode}:
          {hostIdentityMode === 'server-account'
            ? ' Sign in with the server account secret. A typed learner id, URL parameter, or local-dev hint is not ownership.'
            : ' the learner id below is for the local host only, not your MLV workspace account.'}
          Server restart clears in-memory tokens — sign in again. No grades are cached when the host is down.
        </p>
        {hostState === 'down' && (
          <p className="mlv-warning" role="alert">{hostDetail}</p>
        )}
        {hostState === 'up' && <p className="mlv-kicker">{hostDetail}</p>}
      </header>

      <div className="mlv-waike-panel__auth">
        <label>
          Local dev secret
          <input
            type="password"
            name="local-learning-secret"
            autoComplete="off"
            value={localSecret}
            onChange={(e) => setLocalSecret(e.target.value)}
            aria-label="Local learning host dev secret"
          />
        </label>
        <fieldset className="mlv-waike-panel__roles">
          <legend>Learner session</legend>
          <label>
            Learner id
            <input
              value={learnerSession.learnerId}
              onChange={(e) => setLearnerSession((prev) => ({ ...prev, learnerId: e.target.value }))}
              aria-label="Learner id for local host"
            />
          </label>
          <label>
            Server account id
            <input
              value={learnerAccountId}
              onChange={(e) => setLearnerAccountId(e.target.value)}
              aria-label="Learner server account id"
              autoComplete="off"
            />
          </label>
          <label>
            Server account secret
            <input
              type="password"
              value={learnerAccountSecret}
              onChange={(e) => setLearnerAccountSecret(e.target.value)}
              aria-label="Learner server account secret"
              autoComplete="off"
            />
          </label>
          <button type="button" disabled={busy || hostState !== 'up'} onClick={() => { void signInRole('learner'); }}>
            Sign in learner
          </button>
          <button type="button" disabled={busy || !learnerSession.token} onClick={signOutLearner}>
            Sign out learner
          </button>
        </fieldset>
        <fieldset className="mlv-waike-panel__roles">
          <legend>Instructor session</legend>
          <label>
            Instructor id
            <input
              value={instructorSession.learnerId}
              onChange={(e) => setInstructorSession((prev) => ({ ...prev, learnerId: e.target.value }))}
              aria-label="Instructor id for local host"
            />
          </label>
          <label>
            Server account id
            <input
              value={instructorAccountId}
              onChange={(e) => setInstructorAccountId(e.target.value)}
              aria-label="Instructor server account id"
              autoComplete="off"
            />
          </label>
          <label>
            Server account secret
            <input
              type="password"
              value={instructorAccountSecret}
              onChange={(e) => setInstructorAccountSecret(e.target.value)}
              aria-label="Instructor server account secret"
              autoComplete="off"
            />
          </label>
          <label>
            Target learner id
            <input
              value={targetLearnerId}
              onChange={(e) => setTargetLearnerId(e.target.value)}
              aria-label="Learner being reviewed"
            />
          </label>
          <button type="button" disabled={busy || hostState !== 'up'} onClick={() => { void signInRole('instructor'); }}>
            Sign in instructor
          </button>
          <button type="button" disabled={busy || !instructorSession.token} onClick={signOutInstructor}>
            Sign out instructor
          </button>
        </fieldset>
      </div>

      <section className="mlv-waike-panel__discovery" aria-label="Authorized WAIKE catalog pathways">
        <h4>Course pathways (catalog)</h4>
        <p className="mlv-kicker">
          Server enrollment rules apply. URL track params and editable ids are navigation hints only, not authorization.
        </p>
        {catalogPathwayRows.length === 0 && (
          <p className="mlv-kicker" role="status">Connect the local learning host to list enrollable catalog pathways.</p>
        )}
        <div className="mlv-waike-bar" role="list">
          {catalogPathwayRows.map(({ catalogTrackId }) => {
            const hostAllows = catalogLoaderTrackIds.includes(catalogTrackId);
            const enrolled = enrolledCatalogTrackId === catalogTrackId;
            const unavailable = !hostAllows;
            return (
              <button
                key={catalogTrackId}
                type="button"
                role="listitem"
                className={`mlv-chip${activeCatalogTrackId === catalogTrackId ? ' is-active' : ''}`}
                aria-pressed={activeCatalogTrackId === catalogTrackId}
                disabled={busy || unavailable}
                aria-label={
                  unavailable
                    ? `${catalogTrackId} unavailable on learning host`
                    : `Open pathway ${catalogTrackId}${enrolled ? ' (enrolled)' : ''}`
                }
                onClick={() => { void selectCatalogPathway(catalogTrackId); }}
              >
                {catalogTrackId}{enrolled ? ' · enrolled' : ''}{unavailable ? ' · unavailable' : ''}
              </button>
            );
          })}
        </div>
      </section>

      <nav className="mlv-waike-bar" aria-label="Learning panel views">
        <button type="button" className={`mlv-chip${view === 'track' ? ' is-active' : ''}`} aria-pressed={view === 'track'} onClick={() => setView('track')}>Track</button>
        <button
          type="button"
          className={`mlv-chip${view === 'lesson' ? ' is-active' : ''}`}
          aria-pressed={view === 'lesson'}
          disabled={!lessonId}
          onClick={() => { void openLesson(); }}
          aria-label={lessonId ? `Open lesson view for ${lessonId}` : 'Lesson unavailable'}
        >
          Lesson
        </button>
        <button
          type="button"
          className={`mlv-chip${view === 'assignment' ? ' is-active' : ''}`}
          aria-pressed={view === 'assignment'}
          disabled={!assignmentId}
          onClick={() => { void openAssignment(); }}
          aria-label={assignmentId ? `Open assignment view for ${assignmentId}` : 'Assignment unavailable'}
        >
          Assignment
        </button>
        <button
          type="button"
          className={`mlv-chip${view === 'review' ? ' is-active' : ''}`}
          aria-pressed={view === 'review'}
          disabled={!learnerProtected}
          onClick={() => {
            if (!learnerProtected) {
              setError('Sign in as learner first.');
              return;
            }
            void refreshAssignmentState();
            setView('review');
          }}
          aria-label="Open learner review and gradebook"
        >
          Review
        </button>
        <button type="button" className={`mlv-chip${view === 'instructor' ? ' is-active' : ''}`} aria-pressed={view === 'instructor'} onClick={() => setView('instructor')} aria-label="Open instructor desk">Instructor</button>
      </nav>

      <p className="mlv-status" role="status" aria-live="polite">{status || '\u00a0'}</p>
      {error && <p className="mlv-warning" role="alert">{error}</p>}

      {view === 'track' && (
        <article>
          <h4>Enrolled pathway: {activeCatalogTrackId}</h4>
          {!catalog && <p className="mlv-kicker">Sign in as learner to load weeks and assignments from disk.</p>}
          {catalog && (
            <>
              <h5 id="mlv-waike-lessons-heading">Week lessons (catalog)</h5>
              {catalog.lesson_ids.length === 0 ? (
                <p className="mlv-warning" role="status">Lesson catalog unavailable — no week lesson files on disk.</p>
              ) : (
                <div className="mlv-waike-bar" role="group" aria-labelledby="mlv-waike-lessons-heading">
                  {catalog.lesson_ids.map((id) => (
                    <button
                      key={id}
                      type="button"
                      className={`mlv-chip${selectedLessonId === id ? ' is-active' : ''}`}
                      aria-pressed={selectedLessonId === id}
                      aria-label={`Open lesson ${id}`}
                      onClick={() => { setSelectedLessonId(id); void openLesson(id); }}
                    >
                      {id}
                    </button>
                  ))}
                </div>
              )}
              <h5 id="mlv-waike-assignments-heading">Assignments (catalog)</h5>
              {catalog.assignment_ids.length === 0 ? (
                <p className="mlv-warning" role="status">Assignment catalog unavailable — no assignment files on disk.</p>
              ) : (
                <div className="mlv-waike-bar" role="group" aria-labelledby="mlv-waike-assignments-heading">
                  {catalog.assignment_ids.map((id) => (
                    <button
                      key={id}
                      type="button"
                      className={`mlv-chip${selectedAssignmentId === id ? ' is-active' : ''}`}
                      aria-pressed={selectedAssignmentId === id}
                      aria-label={`Open assignment ${id}`}
                      onClick={() => { setSelectedAssignmentId(id); void openAssignment(id); }}
                    >
                      {id}
                    </button>
                  ))}
                </div>
              )}
            </>
          )}
        </article>
      )}

      {view === 'lesson' && learnerProtected && (
        <article
          className="mlv-waike-md"
          dangerouslySetInnerHTML={{ __html: lessonHtml }}
          aria-label="Sanitized lesson markdown"
        />
      )}
      {view === 'lesson' && !learnerProtected && (
        <p className="mlv-warning" role="status">Sign in as learner to view lesson content.</p>
      )}

      {view === 'assignment' && learnerProtected && (
        <>
          <article
            className="mlv-waike-md"
            dangerouslySetInnerHTML={{ __html: assignmentHtml }}
            aria-label="Sanitized assignment brief"
          />
          <label className="mlv-waike-draft">
            Draft response
            <textarea
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              rows={8}
              aria-label="Assignment draft"
            />
          </label>
          <div className="mlv-toolbar">
            <button type="button" disabled={busy} onClick={() => { void saveDraft(); }} aria-label="Save draft">Save draft</button>
            <button type="button" disabled={busy} onClick={() => { void submitDraft(); }} aria-label="Submit assignment">Submit</button>
          </div>
        </>
      )}
      {view === 'assignment' && !learnerProtected && (
        <p className="mlv-warning" role="status">Sign in as learner to view assignment content.</p>
      )}

      {view === 'review' && learnerProtected && (
        <article>
          <h4>Learner review</h4>
          {review ? (
            <>
              <p>Assessment score (server): {String(review.assessment_score ?? '—')}</p>
              <p>Matches latest submission: {String(review.assessment_matches_latest_submission ?? false)}</p>
              <p>Return note: {String((review.revision_request as { text?: string })?.text ?? '—')}</p>
              <p>
                Instructor feedback: {String((review.instructor_feedback as { text?: string } | undefined)?.text ?? '—')}
              </p>
              <p>
                Final assessment note: {String((review.instructor_assessment as { note?: string } | undefined)?.note ?? '—')}
              </p>
              <h5>Revision history (server)</h5>
              <pre className="mlv-waike-pre" aria-label="Submission revision history">
                {JSON.stringify(review.revision_history ?? [], null, 2)}
              </pre>
            </>
          ) : (
            <p>Submit at least once to open learner review.</p>
          )}
          <h4>Gradebook row</h4>
          {gradebookRow ? (
            <pre className="mlv-waike-pre">{JSON.stringify(gradebookRow, null, 2)}</pre>
          ) : (
            <p>No gradebook row yet.</p>
          )}
          <button type="button" onClick={() => { void refreshAssignmentState(); }} aria-label="Refresh review without reload">Refresh review</button>
        </article>
      )}
      {view === 'review' && !learnerProtected && (
        <p className="mlv-warning" role="status">Sign in as learner to view grades and revision history.</p>
      )}

      {view === 'instructor' && instructorProtected && (
        <article>
          <h4>Instructor desk</h4>
          <label>
            Feedback (required before return)
            <textarea value={feedbackNote} onChange={(e) => setFeedbackNote(e.target.value)} rows={2} aria-label="Instructor feedback" />
          </label>
          <button type="button" disabled={busy} onClick={() => { void runInstructorFeedback(); }} aria-label="Post instructor feedback">Post feedback</button>
          <label>
            Return note
            <textarea value={returnNote} onChange={(e) => setReturnNote(e.target.value)} rows={2} aria-label="Return for revision note" />
          </label>
          <button type="button" disabled={busy} onClick={() => { void runInstructorReturn(); }} aria-label="Return assignment for revision">Return for revision</button>
          <button type="button" disabled={busy} onClick={() => { void loadInstructorGradebook(); }} aria-label="Load learner submission revision">Load submission</button>
          {instructorGradebook && (
            <pre className="mlv-waike-pre">{JSON.stringify(instructorGradebook, null, 2)}</pre>
          )}
          <label>
            Assessment score
            <input value={assessScore} onChange={(e) => setAssessScore(e.target.value)} aria-label="Assessment score" />
          </label>
          <label>
            Assessment note
            <textarea value={assessNote} onChange={(e) => setAssessNote(e.target.value)} rows={2} aria-label="Assessment note" />
          </label>
          <button type="button" disabled={busy} onClick={() => { void runInstructorAssess(); }} aria-label="Assess current submission revision">Assess current revision</button>
          {audit && (
            <>
              <h4>Audit metadata</h4>
              <pre className="mlv-waike-pre">{JSON.stringify(audit, null, 2)}</pre>
            </>
          )}
        </article>
      )}
      {view === 'instructor' && !instructorProtected && (
        <p className="mlv-warning" role="status">Sign in as instructor to view the instructor desk.</p>
      )}

      <p>
        <a href={returnHref} className="mlv-chip" aria-label="Return to campus world location">Return to campus</a>
      </p>
    </section>
  );
}
