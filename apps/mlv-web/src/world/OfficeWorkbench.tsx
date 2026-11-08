import { useCallback, useEffect, useMemo, useState } from 'react';
import { DEFAULT_LOCAL_MLV_LEARNING_BASE, LocalMlvLearningClient } from '@3k-mlv/campus';

type OfficeProject = {
  id: string;
  title: string;
  body?: string;
  visibility?: string;
  shared_with?: string[];
  owner_learner_id?: string;
  default_private?: boolean;
};

type Props = {
  open: boolean;
};

function isoNow() {
  return new Date().toISOString();
}

export default function OfficeWorkbench({ open }: Props) {
  const baseUrl = import.meta.env.VITE_LOCAL_MLV_LEARNING_URL || DEFAULT_LOCAL_MLV_LEARNING_BASE;
  const client = useMemo(() => new LocalMlvLearningClient(baseUrl), [baseUrl]);
  const [hostState, setHostState] = useState<'checking' | 'up' | 'down'>('checking');
  const [identityMode, setIdentityMode] = useState('development-only');
  const [localSecret, setLocalSecret] = useState('');
  const [learnerId, setLearnerId] = useState('');
  const [accountId, setAccountId] = useState('');
  const [accountSecret, setAccountSecret] = useState('');
  const [token, setToken] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [note, setNote] = useState('');
  const [recipientLearnerId, setRecipientLearnerId] = useState('');
  const [projects, setProjects] = useState<OfficeProject[]>([]);
  const [opened, setOpened] = useState<OfficeProject | null>(null);
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const health = await client.health();
      if (cancelled) return;
      if (!health.ok) {
        setHostState('down');
        setError('The learning host is not answering. The office cannot save a project until it is up.');
        return;
      }
      const mode = typeof health.body.identity_mode === 'string' ? health.body.identity_mode : 'development-only';
      setIdentityMode(mode);
      setHostState('up');
    })();
    return () => {
      cancelled = true;
    };
  }, [client]);

  const refresh = useCallback(async (sessionToken: string) => {
    const listed = await client.listPrivateProjects(sessionToken);
    if (!listed.ok) {
      setError(typeof listed.body.reason === 'string' ? listed.body.reason : 'Could not list projects');
      setProjects([]);
      return;
    }
    const rows = Array.isArray(listed.body.projects) ? listed.body.projects as OfficeProject[] : [];
    setProjects(rows);
  }, [client]);

  const signIn = useCallback(async () => {
    setError('');
    setBusy(true);
    setOpened(null);
    setProjects([]);
    const serverAccount = identityMode === 'server-account';
    if (serverAccount) {
      if (!accountId.trim() || !accountSecret.trim()) {
        setError('Server account id and account secret are required. A typed learner id is not ownership.');
        setBusy(false);
        return;
      }
    } else if (!learnerId.trim() || !localSecret.trim()) {
      setError('Development sign-in needs the local host learner id and local secret. That is not production ownership.');
      setBusy(false);
      return;
    }
    if (token) void client.signOut(token);
    const signed = await client.signIn(serverAccount ? {
      accountId: accountId.trim(),
      accountSecret: accountSecret.trim(),
      now: isoNow(),
    } : {
      learnerId: learnerId.trim(),
      localSecret: localSecret.trim(),
      now: isoNow(),
    });
    if (!signed.ok || typeof signed.body.token !== 'string') {
      setToken(null);
      setBusy(false);
      setError(typeof signed.body.reason === 'string' ? signed.body.reason : 'Sign-in failed');
      return;
    }
    setToken(signed.body.token);
    await refresh(signed.body.token);
    setBusy(false);
    setStatus(signed.body.production_ownership === true
      ? 'Signed in with the server account. New office projects stay private.'
      : 'Signed in for development only. This is not production ownership. New office projects stay private.');
  }, [accountId, accountSecret, client, identityMode, learnerId, localSecret, refresh, token]);

  const createProject = useCallback(async () => {
    if (!token) {
      setError('Sign in before creating a project.');
      return;
    }
    setError('');
    setBusy(true);
    const created = await client.createPrivateProject(token, { title, body: note, now: isoNow() });
    setBusy(false);
    if (!created.ok) {
      setError(typeof created.body.reason === 'string' ? created.body.reason : 'Create failed');
      return;
    }
    const project = created.body.project as OfficeProject;
    setOpened(project);
    setTitle('');
    setNote('');
    setStatus(`Saved “${project.title}” as a private project.`);
    await refresh(token);
  }, [client, note, refresh, title, token]);

  const reopen = useCallback(async (projectId: string) => {
    if (!token) return;
    setError('');
    setBusy(true);
    const read = await client.readPrivateProject(token, projectId);
    setBusy(false);
    if (!read.ok) {
      setOpened(null);
      setError(typeof read.body.reason === 'string' ? read.body.reason : 'Could not reopen the project');
      return;
    }
    const project = read.body.project as OfficeProject;
    setOpened(project);
    setStatus(`Reopened “${project.title}”.`);
  }, [client, token]);

  const share = useCallback(async () => {
    if (!token || !opened) return;
    setError('');
    setBusy(true);
    const shared = await client.sharePrivateProject(token, {
      projectId: opened.id,
      recipientLearnerId: recipientLearnerId.trim(),
      now: isoNow(),
    });
    setBusy(false);
    if (!shared.ok) {
      setError(typeof shared.body.reason === 'string' ? shared.body.reason : 'Share failed');
      return;
    }
    setOpened(shared.body.project as OfficeProject);
    setRecipientLearnerId('');
    setStatus('Shared with the account you named. It stays hidden from every other account.');
    await refresh(token);
  }, [client, opened, recipientLearnerId, refresh, token]);

  if (!open) return null;

  return (
    <section
      id="home-office-workbench"
      className="mlv-waike-panel mlv-office-workbench"
      aria-label="Office workbench"
      data-office-workbench="open"
      data-identity-mode={identityMode}
    >
      <header className="mlv-waike-panel__header">
        <h3>Office workbench</h3>
        <p className="mlv-kicker">
          Identity mode {identityMode}. A project created here is stored for the signed-in account and starts private.
          Sharing is a separate action to one authorized account. A URL or a typed id does not open someone else&apos;s project.
          Development sign-in is not production ownership.
        </p>
        {hostState === 'down' && <p className="mlv-warning" role="alert">{error}</p>}
      </header>
      <div className="mlv-waike-panel__auth">
        <label>
          Local dev secret
          <input
            type="password"
            autoComplete="off"
            aria-label="Office local dev secret"
            value={localSecret}
            onChange={(event) => setLocalSecret(event.target.value)}
          />
        </label>
        <label>
          Development learner id
          <input
            aria-label="Office development learner id"
            autoComplete="off"
            value={learnerId}
            onChange={(event) => setLearnerId(event.target.value)}
          />
        </label>
        <label>
          Server account id
          <input
            aria-label="Office server account id"
            autoComplete="off"
            value={accountId}
            onChange={(event) => setAccountId(event.target.value)}
          />
        </label>
        <label>
          Server account secret
          <input
            type="password"
            aria-label="Office server account secret"
            autoComplete="off"
            value={accountSecret}
            onChange={(event) => setAccountSecret(event.target.value)}
          />
        </label>
        <button type="button" disabled={busy || hostState !== 'up'} onClick={() => { void signIn(); }}>
          Sign in to office
        </button>
      </div>
      {token && (
        <form
          className="mlv-waike-panel__auth"
          onSubmit={(event) => {
            event.preventDefault();
            void createProject();
          }}
        >
          <label>
            Project title
            <input
              aria-label="Private project title"
              value={title}
              onChange={(event) => setTitle(event.target.value)}
            />
          </label>
          <label>
            Project note
            <textarea
              aria-label="Private project note"
              rows={4}
              value={note}
              onChange={(event) => setNote(event.target.value)}
            />
          </label>
          <button type="submit" disabled={busy}>Create private project</button>
        </form>
      )}
      {token && (
        <div aria-label="Private projects">
          {projects.length === 0 && <p>No private projects on this account yet.</p>}
          <ul>
            {projects.map((project) => (
              <li key={project.id} data-project-id={project.id} data-project-visibility={project.visibility || 'private'}>
                <button type="button" onClick={() => { void reopen(project.id); }}>
                  Reopen {project.title}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
      {opened && (
        <article aria-label="Open private project" data-open-project={opened.id}>
          <h4>{opened.title}</h4>
          <p data-project-body>{opened.body}</p>
          <p className="mlv-kicker">
            {opened.visibility === 'shared'
              ? `Shared with ${(opened.shared_with || []).join(', ') || 'the recorded recipient'}.`
              : 'Private. Nobody else can read this until you share it.'}
          </p>
          <label>
            Recipient learner id
            <input
              aria-label="Share recipient learner id"
              autoComplete="off"
              value={recipientLearnerId}
              onChange={(event) => setRecipientLearnerId(event.target.value)}
            />
          </label>
          <button type="button" disabled={busy || !recipientLearnerId.trim()} onClick={() => { void share(); }}>
            Share with this account
          </button>
        </article>
      )}
      {status && <p role="status">{status}</p>}
      {error && hostState !== 'down' && <p role="alert">{error}</p>}
    </section>
  );
}
