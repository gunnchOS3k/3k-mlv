import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createHttpHubClient, type SessionUser, type AssignmentSummary } from '@waike/hub';
import { AssessmentWorkspace } from '@waike/assessment';
import { InstructorQueue } from '@waike/instructor';
import { renderSanitizedMarkdown } from '@3k-mlv/campus';
import { createWaikeHubProgress, safeWorkspaceBase } from '../../../../packages/shared/src/campus/waikeHubProgress.js';
import './waikeConnectedWorkspace.css';
import { useSurfaceFocus } from '../ui/focusSurface';

type Item = { id: string; title?: string; source_path?: string; assignment_id?: string; no_ai_required?: boolean };
type Catalog = { lessons: Item[]; labs: Item[]; assignments: Item[]; package_id: string; source_commit: string };
type Document = { id: string; markdown: string; source_path: string; source_commit: string; package_id: string };
type Bookmark = { lesson_id: string; pack_id: string; path: string; scroll_offset: number; revision: number; percent_complete: number; updated_at?: string };
type View = 'learn' | 'assignment' | 'instructor';

export default function WaikeConnectedWorkspace({ returnHref, surfaceActive }: { returnHref: string; surfaceActive: boolean }) {
  const token = useRef<string | null>(null);
  const generation = useRef(0);
  const reader = useRef<HTMLDivElement>(null);
  const assessmentHost = useRef<HTMLDivElement>(null);
  const surface = useRef<HTMLElement>(null);
  // Embedded Campus content must preserve world focus until an academic surface opens.
  useSurfaceFocus(surfaceActive, surface);
  const pending = useRef<any>(null);
  const [user, setUser] = useState<SessionUser | null>(null);
  const [sessionToken, setSessionToken] = useState<string | null>(null);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [site, setSite] = useState('');
  const [available, setAvailable] = useState(false);
  const [checking, setChecking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [sections, setSections] = useState<Array<{ section_id: string; title: string }>>([]);
  const [section, setSection] = useState('');
  const [catalog, setCatalog] = useState<Catalog | null>(null);
  const [document, setDocument] = useState<Document | null>(null);
  const [assignments, setAssignments] = useState<AssignmentSummary[]>([]);
  const [assignmentId, setAssignmentId] = useState('');
  const [bookmarks, setBookmarks] = useState<Bookmark[]>([]);
  const [view, setView] = useState<View>('learn');
  const [dirtyAssessment, setDirtyAssessment] = useState(false);
  const [retryHealth, setRetryHealth] = useState(0);
  const hubUrl = import.meta.env.VITE_WAIKE_HUB_URL || '';
  const contentUrl = import.meta.env.VITE_LOCAL_MLV_LEARNING_URL || 'http://127.0.0.1:3929';
  const sourceBound = import.meta.env.VITE_WAIKE_SOURCE_BOUND === 'true';
  const validHub = useMemo(() => { try { return safeWorkspaceBase(hubUrl); } catch { return ''; } }, [hubUrl]);
  const clearCourse = useCallback(() => {
    setCatalog(null); setDocument(null); setAssignments([]); setAssignmentId(''); setBookmarks([]); setDirtyAssessment(false); pending.current = null; setView('learn');
  }, []);
  const clearSession = useCallback(() => {
    generation.current++; token.current = null; setSessionToken(null); setUser(null); setSections([]); setSection(''); clearCourse(); setPassword('');
  }, [clearCourse]);
  const hub = useMemo(() => sourceBound && validHub ? createHttpHubClient(validHub, () => sessionToken, () => {
    if (!sessionToken || token.current !== sessionToken) return;
    clearSession(); setError('Your school session ended. Sign in again; private records have been cleared.');
  }) : null, [validHub, sourceBound, clearSession, sessionToken]);
  const progress = useMemo(() => {
    if (!validHub) return null;
    let deviceId: string | null = null;
    try {
      deviceId = localStorage.getItem('waike_device_id');
      if (!deviceId) { deviceId = `device_${crypto.randomUUID()}`; localStorage.setItem('waike_device_id', deviceId); }
    } catch { deviceId = `device_${crypto.randomUUID()}`; }
    return createWaikeHubProgress({ hubUrl: validHub, getToken: () => token.current, deviceId });
  }, [validHub, sessionToken]);
  const isLearner = Boolean(user?.roles.includes('learner'));
  const isStaff = Boolean(user?.roles.some(role => ['instructor', 'grader', 'site_admin'].includes(role)));

  useEffect(() => {
    let live = true; setChecking(true); setAvailable(false);
    void (async () => {
      try {
        if (!hub || !sourceBound) throw new Error('Your school WAIKE workspace is not configured.');
        const response = await fetch(`${safeWorkspaceBase(hubUrl)}/healthz`, { signal: AbortSignal.timeout(5000) });
        if (!response.ok) throw new Error('WAIKE is temporarily unavailable.');
        if (live) { setAvailable(true); setError(''); }
      } catch (cause) { if (live) setError(String(cause)); }
      finally { if (live) setChecking(false); }
    })();
    return () => { live = false; };
  }, [hub, hubUrl, retryHealth, sourceBound]);

  useEffect(() => () => {
    const old = token.current; generation.current++; token.current = null;
    if (old && hubUrl && sourceBound) void createHttpHubClient(hubUrl, () => old).logout().catch(() => {});
  }, [hubUrl, sourceBound]);

  useEffect(() => {
    if (reader.current && document) {
      const saved = bookmarks.find(row => row.lesson_id === document.id && row.pack_id === document.package_id);
      reader.current.scrollTop = saved?.scroll_offset || 0;
    }
  }, [document, bookmarks]);

  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => { if (dirtyAssessment) { event.preventDefault(); event.returnValue = ''; } };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirtyAssessment]);

  useEffect(() => {
    const host = assessmentHost.current;
    if (!host) return;
    // Observe normal edits without a React capture handler intercepting the
    // reused workspace's controlled textarea change event.
    const edited = (event: Event) => {
      if (!(event.target instanceof HTMLTextAreaElement || event.target instanceof HTMLInputElement)) return;
      const epoch = generation.current;
      queueMicrotask(() => { if (epoch === generation.current) setDirtyAssessment(true); });
    };
    host.addEventListener('input', edited);
    return () => host.removeEventListener('input', edited);
  }, [view, assignmentId, user?.user_id]);

  const permitLeave = useCallback(() => {
    if (dirtyAssessment && !window.confirm('Save your assignment draft before leaving. Leave this work now?')) return false;
    setDirtyAssessment(false); return true;
  }, [dirtyAssessment]);
  useEffect(() => {
    const check = (event: Event) => { if (!permitLeave()) event.preventDefault(); };
    window.addEventListener('mlv-waike-before-leave', check);
    return () => window.removeEventListener('mlv-waike-before-leave', check);
  }, [permitLeave]);

  async function signIn(event: React.FormEvent) {
    event.preventDefault(); if (!hub) return;
    clearSession(); const epoch = generation.current; setBusy(true); setError(''); setMessage('');
    try {
      const session = await hub.login(username.trim(), password, site.trim());
      if (epoch !== generation.current) return;
      token.current = session.token;
      const bound = createHttpHubClient(hubUrl, () => session.token, () => {
        if (token.current === session.token && epoch === generation.current) { clearSession(); setError('School session ended. Sign in again.'); }
      });
      const verified = await bound.me();
      if (epoch !== generation.current) return;
      const rows = verified.roles.includes('learner') ? await bound.learnerHome() : await bound.listSections();
      if (epoch !== generation.current) return;
      setSessionToken(session.token); setUser(verified); setSections(rows); setSection(rows[0]?.section_id || '');
      setMessage(rows.length ? 'Signed in. Choose your course to continue.' : 'No enrolled or assigned courses are available for this account.');
    } catch (cause) { if (epoch === generation.current) { clearSession(); setError(`Sign-in failed: ${String(cause)}`); } }
    finally { setPassword(''); setBusy(false); }
  }

  async function content(sectionId: string, kind: string, id = '') {
    const epoch = generation.current; const requestToken = token.current;
    const url = new URL('/api/v1/mlv/waike/content', safeWorkspaceBase(contentUrl));
    url.search = new URLSearchParams({ section_id: sectionId, kind, id }).toString();
    const response = await fetch(url, { headers: { authorization: `Bearer ${requestToken || ''}` }, signal: AbortSignal.timeout(10000) });
    const result = await response.json();
    if (!response.ok) {
      if (epoch === generation.current && requestToken === token.current) {
        if (response.status === 401) clearSession();
        if (response.status === 403) clearCourse();
      }
      throw new Error(response.status === 401 ? 'Sign in to WAIKE again.' : response.status === 403
        ? 'This account no longer has access to the selected course.'
        : 'Course content is temporarily unavailable. Your saved work remains on the school Hub. Retry or ask your instructor.');
    }
    return result;
  }

  async function openCourse() {
    if (!hub || !section || !permitLeave()) return;
    const epoch = generation.current; const auth = token.current; const selected = section; clearCourse(); setBusy(true); setError('');
    try {
      const [result, work, saved] = await Promise.all([content(selected, 'catalog'), hub.listAssignments(), isLearner && progress ? progress.pull(selected) : Promise.resolve({ lesson_progress: [] })]);
      if (epoch !== generation.current) return;
      const ids = new Set(result.assignments.map((item: Item) => item.assignment_id).filter(Boolean));
      setCatalog(result); setAssignments(work.filter(row => (!row.section_id || row.section_id === selected) && ids.has(row.assignment_id))); setBookmarks(saved.lesson_progress || []);
      setMessage('Course ready. Reading bookmarks and assignment drafts are saved separately; neither awards completion.');
    } catch (cause: any) {
      if (epoch === generation.current && auth === token.current) {
        if (cause.status === 401) clearSession();
        else if (cause.status === 403) clearCourse();
        setError(String(cause));
      }
    }
    finally { setBusy(false); }
  }

  async function openReading(item: Item, kind: 'lesson' | 'lab') {
    if (!permitLeave()) return;
    if (isLearner && item.no_ai_required && item.assignment_id) { setAssignmentId(item.assignment_id); setView('assignment'); return; }
    const epoch = generation.current; setBusy(true); setError('');
    try {
      const result = await content(section, kind, item.id);
      if (epoch === generation.current) { setDocument(result); setView('learn'); pending.current = null; setMessage(`Opened ${item.title || item.id}.`); }
    } catch (cause) { if (epoch === generation.current) setError(String(cause)); }
    finally { setBusy(false); }
  }

  async function saveReading() {
    if (!document || !progress || !user || !isLearner) return;
    const epoch = generation.current; const auth = token.current; setBusy(true); setError('');
    try {
      await progress.save({ sectionId: section, siteId: user.site_id, actorId: user.user_id, document, scrollOffset: reader.current?.scrollTop || 0,
        previous: bookmarks.find(row => row.lesson_id === document.id && row.pack_id === document.package_id), pending: pending.current });
      if (epoch !== generation.current) return;
      pending.current = null;
      const saved = await progress.pull(section);
      if (epoch === generation.current) { setBookmarks(saved.lesson_progress || []); setMessage('Reading position saved — school Hub receipt confirmed.'); }
    } catch (cause: any) {
      if (epoch === generation.current && auth === token.current) {
        if (cause.status === 401) { clearSession(); setError('Your school session ended. Sign in again.'); }
        else if (cause.status === 403) { clearCourse(); setError('Course access ended. Private course content has been cleared.'); }
        else { pending.current = cause.pending; setError(`Bookmark not confirmed. Keep this page open and retry: ${String(cause)}`); }
      }
    }
    finally { setBusy(false); }
  }

  const scopedHub = useMemo(() => {
    if (!hub || !catalog) return hub;
    const ids = new Set(catalog.assignments.map(item => item.assignment_id).filter(Boolean));
    return { ...hub,
      listAssignments: async () => (await hub.listAssignments()).filter(row => (!row.section_id || row.section_id === section) && ids.has(row.assignment_id)),
      getAssignment: (id: string, requestedSection?: string) => {
        if (!ids.has(id) || (requestedSection && requestedSection !== section)) return Promise.reject(new Error('Assignment is outside the selected course.'));
        return hub.getAssignment(id, section);
      },
    };
  }, [hub, catalog, section]);

  return <section ref={surface} className="mlv-waike-panel mlv-waike-connected" aria-label="Connected My WAIKE">
    <h3 data-surface-heading tabIndex={-1}>My WAIKE learning workspace</h3>
    <p>Sign in with your school WAIKE account. Your courses, assignment receipts and instructor feedback stay in WAIKE.</p>
    <p role="status" aria-live="polite">{checking ? 'Checking school WAIKE…' : message || (available ? 'School WAIKE is reachable.' : 'School WAIKE is unavailable. Saved work has not been changed.')}</p>
    {error && <p role="alert">{error}</p>}
    <button type="button" onClick={() => setRetryHealth(value => value + 1)} disabled={checking}>Retry connection</button>
    {!user ? <form onSubmit={signIn} aria-label="School WAIKE sign in">
      <label>School site<input required value={site} onChange={event => setSite(event.target.value)} autoComplete="organization" /></label>
      <label>WAIKE username<input required value={username} onChange={event => setUsername(event.target.value)} autoComplete="username" /></label>
      <label>WAIKE password<input required type="password" value={password} onChange={event => setPassword(event.target.value)} autoComplete="current-password" /></label>
      <button type="submit" disabled={busy || !available}>Sign in to WAIKE</button>
    </form> : <>
      <p>Signed in as {user.display_name}</p>
      <button type="button" onClick={() => { if (!permitLeave()) return; void hub?.logout().catch(() => {}); clearSession(); setMessage('Signed out. Private learning records cleared from this workspace.'); }}>Sign out of WAIKE</button>
      <label htmlFor="waike-section">Your enrolled or assigned course</label><select id="waike-section" value={section} onChange={event => { if (!permitLeave()) return; generation.current++; setSection(event.target.value); clearCourse(); }}>
        {!sections.length && <option value="">No available courses</option>}
        {sections.map(row => <option key={row.section_id} value={row.section_id}>{row.title}</option>)}
      </select>
      <button type="button" disabled={busy || !section} onClick={() => void openCourse()}>Start or resume learning</button>
      {catalog && <>
        <nav aria-label="WAIKE learning tools">
          <button type="button" onClick={() => { if (permitLeave()) setView('learn'); }}>Lessons and labs</button>
          {isLearner && <button type="button" onClick={() => { if (permitLeave()) setView('assignment'); }}>Assignments</button>}
          {isStaff && <button type="button" onClick={() => { if (permitLeave()) setView('instructor'); }}>Instructor review</button>}
        </nav>
        {view === 'learn' && <>
          <h4>Lessons</h4>
          <ul>{catalog.lessons?.map(item => <li key={item.id}><button type="button" disabled={busy} onClick={() => void openReading(item, 'lesson')}>{item.title || item.id}</button></li>)}</ul>
          <h4>Labs</h4>
          <ul>{catalog.labs?.map(item => <li key={item.id}><button type="button" disabled={busy} onClick={() => void openReading(item, 'lab')}>{item.title || item.id}{item.no_ai_required ? ' · supervised assessment' : ''}</button></li>)}</ul>
          {bookmarks.length > 0 && <p>Saved reading positions: {bookmarks.map(row => row.lesson_id).join(', ')}</p>}
          {document && <>
            <div ref={reader} className="mlv-waike-reading" tabIndex={0} aria-label="WAIKE lesson or lab" dangerouslySetInnerHTML={{ __html: renderSanitizedMarkdown(document.markdown).html }} />
            {isLearner && <button type="button" disabled={busy} onClick={() => void saveReading()}>Save reading position</button>}
          </>}
        </>}
        {view === 'assignment' && isLearner && <div ref={assessmentHost}>
          <label htmlFor="waike-assignment">Available assignment</label><select id="waike-assignment" value={assignmentId} onChange={event => { if (!permitLeave()) return; setAssignmentId(event.target.value); setDirtyAssessment(false); }}>
            <option value="">Choose an assignment</option>
            {assignments.map(row => <option key={row.assignment_id} value={row.assignment_id}>{row.title}</option>)}
          </select>
          {assignmentId && scopedHub && <AssessmentWorkspace key={`${user.user_id}:${section}:${assignmentId}`} hub={scopedHub} sectionId={section} assignmentId={assignmentId} />}
        </div>}
        {view === 'instructor' && isStaff && scopedHub && <InstructorQueue key={`${user.user_id}:${section}`} hub={scopedHub} sectionId={section} />}
      </>}
    </>}
    <p><a href={returnHref} >Leave WAIKE and return to Campus</a></p>
  </section>;
}
