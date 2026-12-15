import { freshPracticeSession } from './campus/campusNotebook.mjs';
import { retainOwner } from './world/avatarLook.mjs';
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  isSupabaseConfigured,
  parseMlvDeepLink,
  supabase,
  useAuth,
  useMlvWorkspace,
  type MlvNode,
  type MlvWorldPlacement,
  type Project,
} from '@3k-mlv/shared';
import { suggestLocalLearningLearnerId } from '@3k-mlv/campus';
import Phone from './ui/Phone';
import ListWorkspace from './ui/ListWorkspace';
import FileViewer from './ui/FileViewer';
import { createBrowserWorkspace } from './workspace/browserStore';
import { createWorkspaceSession } from './workspace/workspaceSession.mjs';
import { describeOffline } from './workspace/offline';
import './campus/campus.css';
import { portalReturnHref } from './portalReturn.mjs';
import { sceneById } from './world/worldDefs';
import OfficeWorkbench from './world/OfficeWorkbench';
import { privateHomeMedia } from './world/homeInteriors.mjs';
import type { WorldEntry, WorldSceneId } from './world/types';
import { readReturnContext } from './world/ReturnContext';
import {
  campusSlugFromHash,
  homePrivacyView,
  ownWardrobeDisclosure,
  readHomeOwnerId,
  sceneHash,
  sceneIdForAcademicHash,
} from './world/vicinityDestinations.mjs';

const CampusLanding = lazy(() => import('./campus/CampusLanding'));
const Atlas = lazy(() => import('./campus/Atlas'));
import { galleryPanelId } from './world/galleryInteriors.mjs';

function openGalleryPanel(id: string | null) {
  if (!id) return;
  const heading = document.getElementById(id);
  heading?.focus({ preventScroll: true });
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  heading?.scrollIntoView({ behavior: reduceMotion ? 'instant' : 'smooth', block: 'start' });
}

const DigitalCampus = lazy(() => import('./campus/DigitalCampus'));
const Library = lazy(() => import('./campus/Library'));
const StudyRooms = lazy(() => import('./campus/StudyRooms'));
const LectureHall = lazy(() => import('./campus/LectureHall'));
const MediaCenter = lazy(() => import('./campus/MediaCenter'));
const GallerySite = lazy(() => import('./campus/GallerySite'));
const WaikeCenter = lazy(() => import('./campus/WaikeCenter'));
const NetworkTwinLab = lazy(() => import('./campus/NetworkTwinLab'));
const ResearchSurface = lazy(() => import('./campus/ResearchSurface'));
const WorldRuntime = lazy(() => import('./world/WorldRuntime'));
const CampusWorld = lazy(() => import('./three/CampusWorld'));

const CAMPUS_ENTRY_PHASE: Record<string, string> = {
  gary: 'PILOT',
  ghana: 'PILOT',
  guyana: 'PILOT',
  geelong: 'PILOT',
  germany: 'PILOT',
  gaza: 'RECOVERY_NETWORK',
  'graham-land': 'REMOTE_LEARNING_LAB',
};

type Site = 'COMMONS' | 'HOME' | 'TRANSIT' | 'CAMPUS' | 'GALLERY';

function PortalReturn({ href }: { href: string | null }) {
  if (!href) return null;
  return (
    <a className="mlv-portal-return" href={href} aria-label="Return to gunnchOS">
      ← gunnchOS
    </a>
  );
}

function siteForScene(sceneId: string | null): Site {
  if (sceneId === 'commons') return 'COMMONS';
  if (sceneId === 'transit') return 'TRANSIT';
  if (sceneId?.startsWith('home-')) return 'HOME';
  if (sceneId?.startsWith('gallery-')) return 'GALLERY';
  if (sceneId && sceneById(sceneId)?.campusSlug) return 'CAMPUS';
  return 'COMMONS';
}

function siteFromRoute(kind: string | null, sceneId: string | null): Site {
  if (kind === 'scene') return siteForScene(sceneId);
  if (kind === 'commons') return 'COMMONS';
  if (kind === 'home') return 'HOME';
  if (kind === 'transit') return 'TRANSIT';
  if (kind === 'gallery') return 'GALLERY';
  if (kind && ['campus', 'atlas', 'academic', 'library', 'study', 'lecture', 'media', 'research'].includes(kind)) {
    return 'CAMPUS';
  }
  return 'COMMONS';
}

type SessionUser = { id: string; email?: string; user_metadata?: { full_name?: string } };

const PRACTICE_STORAGE_ERROR = 'Allow tab storage to start an isolated practice session.';
const LOCAL_TEST_SESSION_KEY = 'mlv.local_test_identity.active';
const LOCAL_TEST_USER: SessionUser = {
  id: '11111111-1111-4111-8111-111111111111',
  email: 'alice-local-test@mlv.local',
  user_metadata: { full_name: 'Alice (local test identity)' },
};

export default function App() {
  const [user, setUser] = useState<SessionUser | null>(null);
  const [phoneOpen, setPhoneOpen] = useState(false);
  const [listOpen, setListOpen] = useState(true);
  const [projects, setProjects] = useState<Project[]>([]);
  const [nodes, setNodes] = useState<MlvNode[]>([]);
  const [placements, setPlacements] = useState<MlvWorldPlacement[]>([]);
  const [homeTheme, setHomeTheme] = useState('cozy');
  const [viewer, setViewer] = useState<{ node: MlvNode; blob: Blob | null } | null>(null);
  const [status, setStatus] = useState('');
  const [route, setRoute] = useState(() => parseMlvDeepLink(window.location.hash || window.location.href));
  const [privateWaikeScore, setPrivateWaikeScore] = useState<string | null>(null);
  const viewerRequest = useRef(0);
  const portalHref = portalReturnHref(import.meta.env.VITE_GUNNCHOS_PORTAL_URL);

  const { signInWithGitHub, signOut } = useAuth();
  const remote = useMlvWorkspace();
  const local = useMemo(() => createBrowserWorkspace(), []);
  const workspaceSession = useMemo(() => createWorkspaceSession(), []);
  const closeViewer = useCallback(() => {
    viewerRequest.current++;
    setViewer(null);
  }, []);

  const acceptedLearningHash = useRef(window.location.hash);
  const restoringLearningHash = useRef(false);
  useEffect(() => {
    const onHash = () => {
      if (restoringLearningHash.current) { restoringLearningHash.current = false; return; }
      const leave = new Event('mlv-waike-before-leave', { cancelable: true });
      if (!window.dispatchEvent(leave)) {
        restoringLearningHash.current = true;
        window.location.hash = acceptedLearningHash.current || '#/mlv/home';
        return;
      }
      acceptedLearningHash.current = window.location.hash;
      setRoute(parseMlvDeepLink(window.location.hash || window.location.href));
    };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  useEffect(() => {
    if (route.kind !== 'academic') return;
    const panel = document.querySelector('.mlv-waike-panel');
    panel?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [route.kind, route.uri]);

  function switchWorkspace(next: SessionUser | null) {
    retainOwner(next?.id ?? null);
    const changed = workspaceSession.transition(next?.id ?? null);
    setUser(next);
    if (!changed) return;
    closeViewer();
    setNodes([]);
    setPlacements([]);
    setProjects([]);
    setPhoneOpen(false);
    setPrivateWaikeScore(null);
    setHomeTheme('cozy');
    setStatus('');
    if (next) {
      const scope = workspaceSession.capture(next.id);
      // The SDK auth callback must return before starting another SDK request.
      queueMicrotask(() => {
        if (workspaceSession.current(scope)) void loadWorkspace(next);
      });
    }
  }

  useEffect(() => {
    if (!isSupabaseConfigured) {
      if (sessionStorage.getItem(LOCAL_TEST_SESSION_KEY) === 'true') switchWorkspace(LOCAL_TEST_USER);
      return () => { workspaceSession.transition(null); };
    }
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      switchWorkspace((session?.user as SessionUser | undefined) ?? null);
    });
    return () => {
      subscription.unsubscribe();
      workspaceSession.transition(null);
    };
  }, []);

  async function loadWorkspace(sessionUser: SessionUser) {
    const scope = workspaceSession.capture(sessionUser.id);
    if (!scope) return;
    const instance = local.ensurePlayerInstance(sessionUser.id);
    setHomeTheme(instance.home_theme);
    refreshLocal(sessionUser);
    if (!isSupabaseConfigured) {
      setStatus('Persistent local metadata store. Supabase is not configured; owner-only browser isolation remains active and file bytes are session-only.');
      return;
    }
    const { error } = await remote.ensurePlayerInstance();
    if (!workspaceSession.current(scope)) return;
    if (error) {
      setStatus('Player instance is temporarily unavailable. Using the local private store.');
      return;
    }
    const [listed, placed] = await Promise.all([remote.listOwnNodes(), remote.listOwnPlacements()]);
    if (!workspaceSession.current(scope)) return;
    if (!listed.error) {
      const remoteNodes = (listed.data as MlvNode[]).filter(node => node.owner_id === sessionUser.id);
      for (const node of remoteNodes) local.insertNode({ id: sessionUser.id }, node);
      setNodes(remoteNodes);
    }
    if (!placed.error) {
      setPlacements((placed.data as MlvWorldPlacement[]).filter(placement => placement.owner_id === sessionUser.id));
    }
    setStatus('Signed in. New uploads default PRIVATE. Hosted workspace sync is active.');
  }

  function refreshLocal(sessionUser: SessionUser) {
    if (!workspaceSession.capture(sessionUser.id)) return;
    setNodes(local.listVisible(sessionUser, sessionUser.id));
    setPlacements(local.listPlacements(sessionUser, sessionUser.id));
  }

  const accountScope = workspaceSession.capture(user?.id ?? null);
  const rememberPrivateScore = useCallback((score: string | null) => {
    if (workspaceSession.current(accountScope)) setPrivateWaikeScore(score);
  }, [accountScope, workspaceSession]);

  const actor = user && accountScope ? { id: user.id } : null;
  const homeOwnerQuery = readHomeOwnerId(route.uri || '');
  const visitingOtherHome = Boolean(actor && homeOwnerQuery && homeOwnerQuery !== actor.id);
  const homePrivacy = actor ? homePrivacyView({
    viewerId: actor.id,
    homeOwnerId: homeOwnerQuery,
    privateScore: privateWaikeScore,
    wardrobe: ownWardrobeDisclosure(),
  }) : null;
  const showPrivateMedia = route.scene_id === 'home-media' && homePrivacy?.private_creations_visible === true;
  const homeMedia = privateHomeMedia(nodes, actor?.id, showPrivateMedia);
  const academicSceneId = route.kind === 'academic'
    ? sceneIdForAcademicHash(route.uri || '', readReturnContext()?.zone || null)
    : null;
  const activeScene = route.scene_id
    ? sceneById(route.scene_id)
    : (academicSceneId ? sceneById(academicSceneId) : undefined);
  const site = siteFromRoute(route.kind, route.scene_id || academicSceneId);
  const campusSlug = activeScene?.campusSlug || (
    route.kind === 'campus' && route.campus_slug !== 'network-twin' ? route.campus_slug : null
  ) || (route.kind === 'academic' ? campusSlugFromHash(route.uri || '') : null);
  const worldEntry: WorldEntry = site === 'CAMPUS' ? 'CAMPUS' : site;
  const initialScene = activeScene?.sceneId || null;
  const networkTwinOpen = route.kind === 'campus'
    && (route.campus_slug === 'network-twin' || (route.campus_rest || []).includes('network-twin'));

  const handleUpload = async (file: File) => {
    if (!actor || !workspaceSession.current(accountScope)) return;
    const result = await local.uploadPrivate(actor, file);
    if (!workspaceSession.current(accountScope)) return;
    if (!result.ok) {
      setStatus(`Upload blocked: ${result.reason}`);
      return;
    }
    refreshLocal({ id: actor.id });
    if (isSupabaseConfigured) {
      const mirrored = await remote.mirrorPrivateUpload(result.node, result.placement, file);
      if (!workspaceSession.current(accountScope)) return;
      if (mirrored.error) {
        setStatus(`${file.name} is PRIVATE in this browser; hosted sync failed (${mirrored.error.message}).`);
        return;
      }
    }
    setStatus(`${file.name} saved PRIVATE on your desk${isSupabaseConfigured ? ' and hosted workspace' : ''}.`);
  };

  const handleShare = async (node: MlvNode) => {
    if (!actor || !workspaceSession.current(accountScope)) return;
    const result = await local.share(actor, node.id);
    if (!result.ok || !workspaceSession.current(accountScope)) return;
    refreshLocal({ id: actor.id });
    let token = result.token;
    let hosted = false;
    if (isSupabaseConfigured) {
      const shared = await remote.createShare(node.id);
      if (!workspaceSession.current(accountScope)) return;
      if (!shared.error && shared.data) {
        token = shared.data.token;
        hosted = true;
      }
    }
    const link = `gunnchos://mlv/share/${token}`;
    await navigator.clipboard?.writeText(link).catch(() => undefined);
    if (!workspaceSession.current(accountScope)) return;
    setStatus(`${hosted ? 'Hosted' : 'Browser-local'} unlisted share link copied. It is not in public discovery.`);
  };

  const handlePublish = async (node: MlvNode) => {
    if (!actor || !workspaceSession.current(accountScope)) return;
    const confirmed = window.confirm(`Publish "${node.name}"? It will become publicly discoverable.`);
    const result = local.publish(actor, node.id, confirmed);
    if (!result.ok) {
      setStatus('Publish cancelled. Node stays private.');
      return;
    }
    refreshLocal({ id: actor.id });
    if (isSupabaseConfigured) {
      const published = await remote.publishNode(node.id, result.node.metadata);
      if (!workspaceSession.current(accountScope)) return;
      if (published.error) {
        setStatus(`${node.name} is PUBLIC in this browser; hosted publish failed (${published.error.message}).`);
        return;
      }
    }
    setStatus(`${node.name} is PUBLIC${isSupabaseConfigured ? ' in the hosted workspace' : ''}.`);
  };

  const handleMakePrivate = async (node: MlvNode) => {
    if (!actor || !workspaceSession.current(accountScope)) return;
    const result = local.unpublish(actor, node.id);
    if (!result.ok) return;
    refreshLocal({ id: actor.id });
    if (isSupabaseConfigured) {
      const privateResult = await remote.makeNodePrivate(node.id, result.node.metadata);
      if (!workspaceSession.current(accountScope)) return;
      if (privateResult.error) {
        setStatus(`${node.name} is PRIVATE in this browser; hosted revoke needs retry (${privateResult.error.message}).`);
        return;
      }
    }
    setStatus(`${node.name} is PRIVATE again. Public access and share links were revoked.`);
  };

  const handleRename = async (node: MlvNode) => {
    if (!actor || !workspaceSession.current(accountScope)) return;
    const name = window.prompt('Rename file', node.name);
    if (!name || !workspaceSession.current(accountScope)) return;
    local.mutate(actor, node.id, { name });
    refreshLocal({ id: actor.id });
    if (isSupabaseConfigured) await remote.updateNode(node.id, { name });
  };

  const handleDelete = async (node: MlvNode) => {
    if (!actor || !workspaceSession.current(accountScope)) return;
    const deletedAt = new Date().toISOString();
    local.mutate(actor, node.id, { deleted_at: deletedAt });
    refreshLocal({ id: actor.id });
    if (isSupabaseConfigured) await remote.updateNode(node.id, { deleted_at: deletedAt });
  };

  const handleOpen = async (node: MlvNode) => {
    if (!actor || !workspaceSession.current(accountScope) || visitingOtherHome ||
        node.owner_id !== actor.id || node.deleted_at) return;
    const request = ++viewerRequest.current;
    let blob = local.blobFor(actor, node.id);
    if (!blob && isSupabaseConfigured) {
      const downloaded = await remote.downloadOwnNode(node);
      if (!downloaded.error) blob = downloaded.data;
    }
    if (workspaceSession.current(accountScope) && request === viewerRequest.current) setViewer({ node, blob });
  };

  useEffect(closeViewer, [closeViewer, route.uri]);

  const navigateToScene = useCallback((sceneId: WorldSceneId) => {
    window.location.hash = sceneHash(sceneId, window.location.hash);
  }, []);

  const handleSignOut = async () => {
    const { error } = await signOut();
    if (!workspaceSession.current(accountScope)) return;
    if (error) {
      setStatus(`Sign out failed: ${error.message}`);
      return;
    }
    sessionStorage.removeItem(LOCAL_TEST_SESSION_KEY);
    switchWorkspace(null);
  };

  useEffect(() => {
    if (!accountScope || route.kind !== 'share' || !route.share_token) return;
    const request = ++viewerRequest.current;
    let cancelled = false;
    const current = () => !cancelled && request === viewerRequest.current && workspaceSession.current(accountScope);
    void (async () => {
      const localShared = await local.openShare(route.share_token!);
      if (!current()) return;
      if (localShared.ok && localShared.node && localShared.shareContext) {
        setViewer({ node: localShared.node, blob: local.blobFor(null, localShared.node.id, localShared.shareContext) });
        setStatus('Opened an unlisted shared node. The bearer token was not added to public discovery.');
        return;
      }
      if (isSupabaseConfigured) {
        const hosted = await remote.openShare(route.share_token!);
        const row = Array.isArray(hosted.data) ? hosted.data[0] : null;
        if (!hosted.error && row && current()) {
          const sharedNode: MlvNode = {
            ...row,
            sha256: null,
            storage_key: null,
            created_at: new Date(0).toISOString(),
            updated_at: new Date(0).toISOString(),
            deleted_at: null,
          } as MlvNode;
          setViewer({ node: sharedNode, blob: null });
          setStatus('Opened a hosted unlisted share. Private storage bytes remain protected by the backend boundary.');
          return;
        }
      }
      if (current()) setStatus('Share link is unknown, expired, revoked, or unavailable in this environment.');
    })();
    return () => { cancelled = true; };
  }, [route.kind, route.share_token, accountScope, workspaceSession, local]);

  useEffect(() => {
    if (!workspaceSession.current(accountScope) || !actor || !route.node_id || !['node', 'public'].includes(route.kind || '')) return;
    const node = nodes.find((candidate) => candidate.owner_id === actor.id && candidate.id === route.node_id);
    if (!node || (route.kind === 'public' && node.visibility !== 'public')) {
      setStatus('Requested node is unavailable for this identity and visibility state.');
      return;
    }
    const blob = actor ? local.blobFor(actor, node.id) : null;
    setViewer({ node, blob });
  }, [route.kind, route.node_id, accountScope, workspaceSession, nodes, actor?.id, local]);

  if (!user) {
    return (
      <main className="mlv-sign-in">
        <PortalReturn href={portalHref} />
        <h1>3k MLV</h1>
        <h2>My Little Vicinity</h2>
        {status === PRACTICE_STORAGE_ERROR && <p role="alert">{PRACTICE_STORAGE_ERROR}</p>}
        <p>A private-by-default gunnchOS world workspace. New files start PRIVATE.</p>
        {!isSupabaseConfigured && (
          <p className="mlv-warning">
            Supabase env is not configured. GitHub OAuth will not complete until
            <code> VITE_SUPABASE_URL </code> and <code> VITE_SUPABASE_ANON_KEY </code> are set.
          </p>
        )}
        <button type="button" onClick={() => signInWithGitHub()}>Sign in with GitHub</button>
        {!isSupabaseConfigured && (
          <button
            type="button"
            onClick={() => {
              try {
                if (!freshPracticeSession()) throw new Error();
                sessionStorage.setItem(LOCAL_TEST_SESSION_KEY, 'true');
              } catch {
                setStatus(PRACTICE_STORAGE_ERROR);
                return;
              }
              switchWorkspace(LOCAL_TEST_USER);
              setStatus('Local test identity only. Not production GitHub OAuth.');
            }}
          >
            Enter local test identity
          </button>
        )}
        {route.valid && route.kind && (
          <p>Pending route: {route.kind}{route.node_id ? ` ${route.node_id}` : ''}</p>
        )}
      </main>
    );
  }

  return (
    <div className="mlv-shell">
      <header className="mlv-topbar">
        <div>
          <h1>3k MLV</h1>
          <p>Welcome back, {user.user_metadata?.full_name || user.email}</p>
        </div>
        <div className="mlv-topbar__actions">
          <PortalReturn href={portalHref} />
          <nav className="mlv-site-nav" aria-label="World sites">
            <button type="button" aria-current={site === 'COMMONS' ? 'page' : undefined} onClick={() => navigateToScene('commons')}>Commons</button>
            <button type="button" aria-current={site === 'HOME' ? 'page' : undefined} onClick={() => navigateToScene('home-yard')}>Home</button>
            <button type="button" aria-current={site === 'GALLERY' ? 'page' : undefined} onClick={() => navigateToScene('gallery-lobby')}>Gallery</button>
            <button type="button" aria-current={site === 'TRANSIT' || site === 'CAMPUS' ? 'page' : undefined} onClick={() => navigateToScene('transit')}>Campus Transit</button>
          </nav>
          <button type="button" onClick={() => setListOpen((v) => !v)}>
            {listOpen ? 'Hide files' : 'Files (list view)'}
          </button>
          <button type="button" onClick={() => setPhoneOpen(true)}>Phone</button>
          <button type="button" onClick={() => { void handleSignOut(); }}>Sign out</button>
        </div>
      </header>
      <p className="mlv-status" role="status">{status}</p>
      <details className="mlv-connectivity">
        <summary>
          <span className="mlv-connectivity__dot" data-state={isSupabaseConfigured ? 'online' : 'local'} />
          {isSupabaseConfigured ? 'Online' : 'Local shell'}
        </summary>
        <p>
          {describeOffline({
            shellReady: true,
            recentMetadataCached: local.persistenceStatus().metadataPersisted,
            pinnedBytesAvailable: false,
            queuedChanges: 0,
            socialDegraded: !isSupabaseConfigured,
          })}
        </p>
      </details>
      <p className="mlv-kicker">Home theme: {homeTheme} · visible placements: {placements.length}</p>
      <div key={user.id} className={`mlv-stage${route.kind === 'academic' || site === 'CAMPUS' || site === 'GALLERY' ? ' mlv-stage--learning' : ''}`}>
        <Suspense fallback={<p className="mlv-campus">Loading world…</p>}>
          <WorldRuntime
            avatarOwner={user.id}
            initialWorld={worldEntry}
            initialScene={initialScene}
            campusSlug={campusSlug || undefined}
            onStatus={setStatus}
            onSceneChange={navigateToScene}
            onSignOut={handleSignOut}
            onPrivateFile={(destination) => {
              if (destination === 'my-gallery') {
                openGalleryPanel(galleryPanelId(destination));
                return;
              }
              if (destination === 'home-private-media') {
                if (!showPrivateMedia || !workspaceSession.current(accountScope)) return;
                const shelf = document.getElementById('home-private-media');
                shelf?.focus({ preventScroll: true });
                shelf?.scrollIntoView({ block: 'nearest' });
                return;
              }
              if (destination === 'home-private-workspace') {
                if (!homePrivacy?.private_creations_visible || !workspaceSession.current(accountScope)) return;
                document.getElementById('home-office-workbench')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
                setStatus('Opened the office workbench. New projects stay private on this account.');
                return;
              }
              setListOpen(true);
            }}
            onPublicFile={(destination) => openGalleryPanel(galleryPanelId(destination) ?? 'wing-public')}
            onGallery={(destination) => openGalleryPanel(destination.replace(/^#/, ''))}
            onNetworkTwin={(destination) => {
              if (destination.startsWith('#')) window.location.hash = destination;
            }}
            homePrivacy={homePrivacy}
            modalOpen={phoneOpen || viewer !== null}
            massing={(activeScene?.sceneKind === 'campus-arrival' || (route.kind === 'campus' && !networkTwinOpen)) && campusSlug ? (
              <CampusWorld slug={campusSlug} phaseId={CAMPUS_ENTRY_PHASE[campusSlug] || 'PILOT'} />
            ) : undefined}
          />
        </Suspense>
        {site === 'HOME' && visitingOtherHome && (
          <p data-home-files="hidden">Private files from your account are not shown in this home.</p>
        )}
        {site === 'HOME' && !visitingOtherHome && homePrivacy?.private_creations_visible && (
          <OfficeWorkbench open={route.scene_id === 'home-office'} />
        )}
        {showPrivateMedia && (
          <section className="mlv-list" aria-labelledby="home-private-media">
            <h2 id="home-private-media" tabIndex={-1}>Private media console</h2>
            {homeMedia.length > 0 ? (
              <ul>
                {homeMedia.map((node) => (
                  <li key={node.id}>
                    <button type="button" onClick={() => { void handleOpen(node); }}>Open {node.name}</button>
                  </li>
                ))}
              </ul>
            ) : (
              <p>Upload your own photos, music, or video from Files to open them here.</p>
            )}
          </section>
        )}
        {site === 'HOME' && listOpen && !visitingOtherHome && (
          <ListWorkspace
            nodes={nodes.filter((n) => n.owner_id === actor?.id && !n.deleted_at)}
            onOpen={handleOpen}
            onShare={handleShare}
            onPublish={handlePublish}
            onMakePrivate={handleMakePrivate}
            onRename={handleRename}
            onDelete={handleDelete}
            onUpload={handleUpload}
          />
        )}
        <Suspense fallback={<p className="mlv-campus">Loading supporting surface…</p>}>
            {site === 'GALLERY' && (
              actor &&
              <GallerySite
                nodes={nodes}
                actor={actor}
                onWorkingCopy={(node) => {
                  if (!workspaceSession.current(accountScope)) return;
                  local.insertNode(actor, node);
                  refreshLocal({ id: actor.id });
                  if (isSupabaseConfigured) void remote.mirrorNode(node);
                  setStatus(`${node.name} saved as a private working copy. It is not public.`);
                }}
                onCreatePrivate={(node) => {
                  if (!workspaceSession.current(accountScope)) return;
                  local.insertNode(actor, node);
                  refreshLocal({ id: actor.id });
                  if (isSupabaseConfigured) void remote.mirrorNode(node);
                  setStatus(`${node.name} is in My Gallery and stays private.`);
                }}
                onPublish={async (node, wing) => {
                  if (!workspaceSession.current(accountScope)) return;
                  const confirmed = window.confirm(`Publish "${node.name}" to ${wing === 'exchange_7gc' ? '7GC Exchange' : 'Public Community Gallery'}?`);
                  const result = local.publishGallery(actor, node.id, confirmed, wing);
                  if (!result.ok) {
                    setStatus('Publish cancelled. My Gallery file stays private.');
                    return;
                  }
                  refreshLocal({ id: actor.id });
                  if (isSupabaseConfigured) {
                    const published = await remote.publishNode(node.id, result.node.metadata);
                    if (!workspaceSession.current(accountScope)) return;
                    if (published.error) {
                      setStatus(`${node.name} is published locally; hosted publish failed (${published.error.message}).`);
                      return;
                    }
                  }
                  setStatus(`${node.name} is published. Public wings only show confirmed assets.`);
                }}
              />
            )}
            {site === 'CAMPUS' && route.kind === 'atlas' && <Atlas />}
            {site === 'CAMPUS' && route.kind === 'academic' && actor && (
              <section className="mlv-campus">
                <WaikeCenter
                  suggestedLearnerId={suggestLocalLearningLearnerId(actor.id)}
                  campusSlug={campusSlug}
                  onProtectedScore={rememberPrivateScore}
                />
              </section>
            )}
            {site === 'CAMPUS' && route.kind === 'library' && <Library />}
            {site === 'CAMPUS' && route.kind === 'study' && actor && <StudyRooms actor={actor} />}
            {site === 'CAMPUS' && route.kind === 'lecture' && <LectureHall />}
            {site === 'CAMPUS' && route.kind === 'media' && <MediaCenter />}
            {site === 'CAMPUS' && route.kind === 'research' && route.research_id && <ResearchSurface projectId={route.research_id} />}
            {site === 'CAMPUS' && networkTwinOpen && <NetworkTwinLab slug={campusSlug} />}
            {site === 'CAMPUS' && route.kind === 'campus' && campusSlug && !networkTwinOpen && <DigitalCampus key={JSON.stringify([user.id,campusSlug])} learnerId={user.id} slug={campusSlug} />}
            {site === 'CAMPUS' && route.kind === 'scene' && campusSlug && <DigitalCampus key={JSON.stringify([user.id,campusSlug])} learnerId={user.id} slug={campusSlug} />}
            {site === 'CAMPUS' && route.kind === 'campus' && !campusSlug && !networkTwinOpen && <CampusLanding />}
        </Suspense>
      </div>
      <Phone
        isOpen={phoneOpen}
        onClose={() => setPhoneOpen(false)}
        projects={projects}
      />
      {viewer && accountScope && (
        <FileViewer node={viewer.node} blob={viewer.blob} onClose={closeViewer} />
      )}
    </div>
  );
}
