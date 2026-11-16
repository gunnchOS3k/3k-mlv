export const SOURCE_DOC: string;
export const TRUTH_STATES: readonly string[];
export const COVERAGE_STATES: readonly string[];
export const EVIDENCE_STATES: readonly string[];
export const WAIKE_CONTRACT_SURFACES: readonly string[];
export const TOP_LEVEL_SITES: readonly string[];
export const CAMPUS_LANDING: ReadonlyArray<{ id: string; label: string; route: string }>;
export const EXAMPLE_REQUIREMENT_IDS: readonly string[];
export const SPECIALIST_WAIKE_TRACKS: Record<string, string>;

export interface CampusRoom {
  key: string;
  name: string;
  kind: string;
  function: string;
  waike: string[];
  specialist: boolean;
  coverage: string;
  evidence: string;
  geometry?: string;
}

export interface CampusPhase {
  id: string;
  token: string;
  label: string;
}

export interface CampusNode {
  id: string;
  slug: string;
  name: string;
  atlas_name: string;
  planning_identity: string;
  planning_model: string;
  local_focus: string;
  truth_state: string;
  character: string[];
  wayfinding: string[];
  avoid: string[];
  layout: string;
  suppress_coordinates?: boolean;
  suppress_sensitive_locations?: boolean;
  no_fake_station_claim?: boolean;
  remote_first?: boolean;
  phases: CampusPhase[];
  rooms: Record<string, CampusRoom[]>;
  extra_shared?: CampusRoom[];
  twin_layers?: CampusRoom[];
}

export const CAMPUS_CATALOG: CampusNode[];
export const SHARED_PROGRAM: CampusRoom[];

export interface CampusRequirement {
  id: string;
  campus_id: string;
  key: string;
  name: string;
  kind: string;
  function: string;
  specialist: boolean;
  digital_route: string;
  digital_object: string;
  waike_links: string[];
  coverage: string;
  evidence_status: string;
  phase: string;
  phase_token: string;
}

export function campusBySlug(slug: string): CampusNode | null;
export function campusById(id: string): CampusNode | null;
export function roomsAvailableAtPhase(campus: CampusNode, phaseId: string): CampusRoom[];
export function evaluateRoomProgramTierIndependence(row: {
  pilot_function_count?: number;
  preferred_function_count?: number;
  full_function_count?: number;
  pilot_completion_closes_full_program?: boolean;
  full_program_requirements_closed?: boolean;
}): {
  ok: boolean;
  reason: string | null;
  packet_requirement_id: 'CAMP-02';
  pilot_function_count?: number;
  preferred_function_count?: number;
  full_function_count?: number;
  pilot_completion_closes_full_program?: boolean;
  full_program_requirements_closed?: boolean;
};
export const CAMP03_PACKET_REQUIREMENT_ID: 'CAMP-03';
export const CAMP03_SOURCE_SLUGS: readonly string[];
export const CAMP03_OPEN_ROLES: readonly string[];
export const CAMP03_RESTRICTED_ROLES: readonly string[];
export function classifyRoomRelationship(room: { key?: string } | null | undefined): string | null;
export function summarizeCampusRoomRelationships(campusSlug: string): {
  ok: boolean;
  reason: string | null;
  packet_requirement_id: 'CAMP-03';
  actual_walkthrough: false;
  HUMAN: false;
  RC2: false;
  V1: false;
  campus_slug?: string;
  counts?: Record<string, number>;
  unclassified?: string[];
  missing_roles?: string[];
};
export function evaluatePublicRoomRelationshipAccess(input?: {
  campusSlug?: string;
  roomKey?: string;
  actorRole?: string;
  bypassRestricted?: boolean;
}): {
  ok: boolean;
  reason: string | null;
  packet_requirement_id: 'CAMP-03';
  actual_walkthrough: false;
  HUMAN: false;
  RC2: false;
  V1: false;
  campus_slug?: string | null;
  room_key?: string | null;
  relationship?: string;
  phase_token?: string;
  restricted?: boolean;
};
export function expandCampusRequirements(campus: CampusNode): CampusRequirement[];
export function buildSourceManifest(): { node_count: number; requirement_count: number; campuses: unknown[] };
export function consumeWaikeContract(adapter: { readSurfaces: () => Record<string, { items?: unknown[]; available?: boolean }> } | null): {
  bound: boolean;
  reason: string | null;
  surfaces: Record<string, { id: string; items: unknown[]; available: boolean }>;
};
export const LOCAL_MLV_CAMPUS_ROOM_CATALOG_TRACKS: Readonly<Record<string, string>>;
export function parseCatalogTrackIdFromHash(hash?: string): string | null;
export function catalogTrackIdForCampusRoom(roomKey: string): string | null;
export function resolveCampusWaikeCatalogTrackId(input?: {
  hashTrackId?: string | null;
  enrolledCatalogTrackId?: string | null;
  roomCatalogTrackId?: string | null;
}): string;
export function buildAcademicCampusHash(input: { surface?: string; campus?: string; catalogTrackId?: string }): string;
export function appendTrackToWaikeCoursesDestination(destination: string, catalogTrackId: string): string;
export function specialistWaikeDeepLink(trackId: string): string | null;
export function galleryPublicOnly<T extends { visibility: string; deleted_at?: string | null }>(nodes: T[]): T[];
export const GALLERY_PRODUCT_ZONES: readonly string[];
export const PUBLIC_GALLERY_ZONES: readonly string[];
export function isPrivateGalleryFile(node: { deleted_at?: string | null; visibility: string; owner_id?: string; metadata?: Record<string, unknown> } | null | undefined): boolean;
export function createMyGalleryAsset(input: { ownerId: string; name?: string; mimeType?: string; extra?: Record<string, unknown> }): { ok: true; node: { id?: string; owner_id: string; visibility: 'private'; metadata: Record<string, unknown>; name: string } } | { ok: false; reason: string };
export function publishGalleryAsset<T extends { metadata?: Record<string, unknown>; visibility: string }>(
  node: T,
  options?: { confirmed?: boolean; wing?: string },
): { ok: true; node: T & { visibility: 'public'; metadata: Record<string, unknown> } } | { ok: false; reason: string; node?: T };
export function friendHomeDoesNotRevealPrivateGallery(input: { homeNodes: Array<{ id: string; owner_id?: string; visibility: string; deleted_at?: string | null; metadata?: Record<string, unknown> }>; friendId?: string | null }): { pass: boolean; leaked_ids: string[]; visible_ids: string[] };
export function publicGalleryAssets<T extends { visibility: string; deleted_at?: string | null; metadata?: Record<string, unknown> }>(nodes: T[]): T[];
export function createStudyRoom(input: { ownerId: string; name?: string; acl?: string[] }): {
  id: string; owner_id: string; name: string; acl: string[]; kind: string; unlimited: boolean;
};
export function studyRoomAclAllows(input: { room: { owner_id?: string; acl?: string[] }; actor?: { id: string } | null }): boolean;
export function friendDoesNotGrantStudyAccess(input: { room: { owner_id?: string; acl?: string[] }; friendId: string }): boolean;
export function createPrivateWorkingCopy<T extends { id: string; metadata?: Record<string, unknown> }>(
  node: T,
  actor: { id: string },
): { ok: true; node: T & { visibility: 'private'; owner_id: string; parent_id: string; metadata: Record<string, unknown> } } | { ok: false; reason: string };

export const NETWORK_LAYERS: readonly string[];
export const DEFAULT_NETWORK_LAYER: string;
export const EVIDENCE_CLASSES: readonly string[];
export const OBJECTIVE_FIELDS: readonly string[];
export const RIC_ALLOWED_STATES: readonly string[];
export const RIC_DISABLED_STATES: readonly string[];
export const DIGITAL_SHADOW_TIMELINE: readonly string[];
export const CANDIDATE_KINDS: ReadonlyArray<{ id: string; label: string; role: string; planning_only: boolean }>;
export const MATERIAL_ASSUMPTIONS: ReadonlyArray<{
  id: string; label: string; profile: string; model: string; provenance: string; evidence_class: string; uncertainty: string; assumption: boolean;
}>;
export const SERVICE_INTENT_TEMPLATES: ReadonlyArray<{
  id: string; label: string; schema_template: string; latency_ms: number; jitter_ms: number; packet_loss_pct: number;
  throughput_mbps: number; reliability: number; continuity_class: string; compute: string; privacy_class: string;
  priority_class: string; provenance: string; uncertainty: string;
}>;
export function exportCampusDesignBundle(slug: string, options?: Record<string, string>): {
  ok: boolean;
  reason?: string | null;
  campus_identity?: string;
  document?: {
    source_manifest_sha256: string;
    evidence_class: string;
    phase: string;
    geometry_fidelity: string;
    zones: Array<{
      campus_requirement_id: string;
      digital_route: string;
      digital_object: string;
      kind: string;
      service_intent_template: string;
      geometry_fidelity: string;
    }>;
    candidate_infrastructure: Array<{
      node_id: string; role: string; height_m_assumption: number; power_dbm_bound: number;
      backhaul: string; orientation_assumption: string; band_profile: string;
    }>;
  };
};
export function consumeOptimizationDocument(doc: unknown, site?: string): {
  ok: boolean;
  document?: { alternatives?: Array<{ alternative_id: string; label: string; objectives: Record<string, number> }>; input_design_hash?: string };
  recommendations: Array<{ recommended_action: string; reason: string; constraints: string; evidence_source: string; allowed_actions: string[] }>;
  label: string;
};
export function descriptiveGrouping(alt: { objectives?: Record<string, number> }): string;
export function geometryDisclaimer(): string;
export function predictedMeasuredLabel(evidenceClass: string): string;
export function proposalActionLabel(): string;
export function ricDisplayState(requested: string): { state: string; enabled: boolean; reason?: string };
export function syntheticLoopLabel(): string;
export function unboundWaikeCampus(): {
  readiness: { ready: number; partial: number };
  consumer_summary: { mode: string };
};

export const REPRESENTATION_STATES: readonly string[];
export const LOCATION_EVIDENCE_CLASSES: readonly string[];
export const STATE_LABELS: Record<string, string>;
export function loadLocationIndex(): { location_ids: string[]; by_campus: Record<string, string[]> };
export function loadLocationRecord(locationId: string): Record<string, unknown> | null;
export function listLocationRecords(): Array<Record<string, unknown>>;
export function locationsForCampus(campusSlug: string): Array<Record<string, unknown>>;
export function reconstructClaimHistory(locationId: string, claimId: string): { ok: boolean; decision_history?: unknown[]; reason?: string };
export function validateLocationRecord(record: Record<string, unknown>): { ok: boolean; errors: string[] };
export function sceneStateLabel(record: Record<string, unknown> | null): { label: string; representation_state: string; capture: string; scene_version: string; metric_accuracy_status: string } | null;
export function assertSourceObservationsImmutableShape(doc?: Record<string, unknown>): { ok: boolean; errors: string[]; count: number };
export const GARY_PILOT_JOURNEY_ID: string;
export const GARY_PILOT_STEPS: ReadonlyArray<{ id: string; room_key: string; title: string; action: string; produces: string }>;
export function createGaryPilotJourney(input: { learnerId: string; now?: string }): { ok: true; journey: Record<string, unknown> } | { ok: false; reason: string };
export function advanceGaryPilotJourney(journey: Record<string, unknown>, stepId: string, opts?: { payload?: Record<string, unknown>; now?: string }): { ok: boolean; journey?: Record<string, unknown>; complete?: boolean; reason?: string };
export function resumeGaryPilotJourney(savedJourney: Record<string, unknown>, opts?: { now?: string }): { ok: boolean; journey?: Record<string, unknown>; reason?: string };
export function garyPilotJourneyProgress(journey: Record<string, unknown>): { done: number; total: number; next_step: unknown; complete: boolean; representation_state: string };

export const PLAYABLE_ACCEPTANCE_NOTE: string;
export function garyTaskPrompt(stepId: string): { prompt: string; field: string; waike_surface: string; min_chars: number } | null;
export function playGaryPilotStep(journey: Record<string, unknown>, stepId: string, opts?: { learnerInput?: string; now?: string; actorId?: string }): Record<string, unknown>;
export function runGaryPlayableAcceptance(opts?: { learnerId?: string; nowBase?: string }): Record<string, unknown>;
export function runNubukePlayableAcceptance(opts?: { learnerId?: string; observation?: string; now?: string }): Record<string, unknown>;
export function runZollvereinKmsPlayableAcceptance(opts?: { learnerId?: string; observation?: string; now?: string }): Record<string, unknown>;
export function runFolkwangPlayableAcceptance(opts?: { learnerId?: string; observation?: string; now?: string }): Record<string, unknown>;
export function runPalestinianMuseumPlayableAcceptance(opts?: { learnerId?: string; observation?: string; now?: string }): Record<string, unknown>;
export function runPortLockroyPlayableAcceptance(opts?: { learnerId?: string; observation?: string; now?: string }): Record<string, unknown>;
export function runIunwArtsSciencesPlayableAcceptance(opts?: { learnerId?: string; observation?: string; now?: string }): Record<string, unknown>;
export function runGeelongGalleryShellPlayableAcceptance(opts?: { learnerId?: string; observation?: string; now?: string }): Record<string, unknown>;
export function runGeelongRone2021PlayableAcceptance(opts?: { learnerId?: string; observation?: string; now?: string }): Record<string, unknown>;
export function runGhanaOfflinePlayable(opts?: { learnerId?: string }): Record<string, unknown>;
export function runGazaPlayable(opts?: { learnerId?: string }): Record<string, unknown>;
export function runGermanySpecialtyPlayable(opts?: { learnerId?: string }): Record<string, unknown>;
export function runGuyanaSpecialtyPlayable(opts?: { learnerId?: string }): Record<string, unknown>;
export function runGrahamSpecialtyPlayable(opts?: { learnerId?: string }): Record<string, unknown>;
export function runGeelongSpecialtyPlayable(opts?: { learnerId?: string }): Record<string, unknown>;
export function offlineSaveConflict(opts?: { localRevision?: string; remoteRevision?: string; prefer?: string }): Record<string, unknown>;

export const GEELONG_DB_JOURNEY_ID: string;
export const GEELONG_DB_STEPS: ReadonlyArray<{ id: string; room_key: string; phase_hint: string; title: string; produces: string; min_chars: number }>;
export const GEELONG_LAYER_REFS: ReadonlyArray<{ location_id: string; role: string }>;
export function createGeelongDesignBuildJourney(opts: { learnerId: string; now?: string }): { ok: boolean; journey?: Record<string, unknown>; reason?: string };
export function advanceGeelongDesignBuildJourney(journey: Record<string, unknown>, stepId: string, opts?: { learnerInput?: string; now?: string; actorId?: string }): Record<string, unknown>;
export function geelongDesignBuildProgress(journey: Record<string, unknown>): { done: number; total: number; next_step: unknown; complete: boolean; active_room_key: string | null; representation_state: string };
export function runGeelongDesignBuildPlayable(opts?: { learnerId?: string; now?: string }): Record<string, unknown>;

export const GERMANY_APPRENTICE_JOURNEY_ID: string;
export const GERMANY_APPRENTICE_STEPS: ReadonlyArray<{ id: string; room_key: string; phase_hint: string; title: string; produces: string; min_chars: number }>;
export function createGermanyApprenticeshipJourney(opts: { learnerId: string; now?: string }): { ok: boolean; journey?: Record<string, unknown>; reason?: string };
export function advanceGermanyApprenticeshipJourney(journey: Record<string, unknown>, stepId: string, opts?: { learnerInput?: string; now?: string; actorId?: string }): Record<string, unknown>;
export function germanyApprenticeshipProgress(journey: Record<string, unknown>): { done: number; total: number; next_step: unknown; complete: boolean; active_room_key: string | null; representation_state: string };
export function runGermanyApprenticeshipPlayable(opts?: { learnerId?: string; now?: string }): Record<string, unknown>;

export const GUYANA_CLIMATE_JOURNEY_ID: string;
export const GUYANA_CLIMATE_STEPS: ReadonlyArray<{ id: string; room_key: string; phase_hint: string; title: string; produces: string; min_chars: number }>;
export function createGuyanaClimateGisJourney(opts: { learnerId: string; now?: string }): { ok: boolean; journey?: Record<string, unknown>; reason?: string };
export function advanceGuyanaClimateGisJourney(journey: Record<string, unknown>, stepId: string, opts?: { learnerInput?: string; now?: string; actorId?: string }): Record<string, unknown>;
export function guyanaClimateGisProgress(journey: Record<string, unknown>): { done: number; total: number; next_step: unknown; complete: boolean; active_room_key: string | null; representation_state: string };
export function runGuyanaClimateGisPlayable(opts?: { learnerId?: string; now?: string }): Record<string, unknown>;

export const GRAHAM_POLAR_JOURNEY_ID: string;
export const GRAHAM_ASSUMPTIONS: ReadonlyArray<string>;
export const GRAHAM_POLAR_STEPS: ReadonlyArray<{ id: string; room_key: string; phase_hint: string; title: string; produces: string; min_chars: number }>;
export function createGrahamPolarTwinJourney(opts: { learnerId: string; now?: string }): { ok: boolean; journey?: Record<string, unknown>; reason?: string };
export function advanceGrahamPolarTwinJourney(journey: Record<string, unknown>, stepId: string, opts?: { learnerInput?: string; now?: string; actorId?: string }): Record<string, unknown>;
export function grahamPolarTwinProgress(journey: Record<string, unknown>): { done: number; total: number; next_step: unknown; complete: boolean; active_room_key: string | null; representation_state: string; no_fake_station: boolean };
export function runGrahamPolarTwinPlayable(opts?: { learnerId?: string; now?: string }): Record<string, unknown>;

export const GHANA_OFFLINE_ROOM_JOURNEY_ID: string;
export const GHANA_OFFLINE_ROOM_STEPS: ReadonlyArray<{ id: string; room_key: string; phase_hint: string; title: string; produces: string; min_chars: number }>;
export function createGhanaOfflineRoomJourney(opts: { learnerId: string; now?: string }): { ok: boolean; journey?: Record<string, unknown>; reason?: string };
export function advanceGhanaOfflineRoomJourney(journey: Record<string, unknown>, stepId: string, opts?: { learnerInput?: string; now?: string; actorId?: string }): Record<string, unknown>;
export function ghanaOfflineRoomProgress(journey: Record<string, unknown>): { done: number; total: number; next_step: unknown; complete: boolean; active_room_key: string | null; representation_state: string };
export function runGhanaOfflineRoomPlayable(opts?: { learnerId?: string; now?: string }): Record<string, unknown>;

export const GAZA_RECOVERY_ROOM_JOURNEY_ID: string;
export const GAZA_RECOVERY_ROOM_STEPS: ReadonlyArray<{ id: string; room_key: string; phase_hint: string; title: string; produces: string; min_chars: number }>;
export function createGazaRecoveryRoomJourney(opts: { learnerId: string; now?: string }): { ok: boolean; journey?: Record<string, unknown>; reason?: string };
export function advanceGazaRecoveryRoomJourney(journey: Record<string, unknown>, stepId: string, opts?: { learnerInput?: string; now?: string; actorId?: string }): Record<string, unknown>;
export function gazaRecoveryRoomProgress(journey: Record<string, unknown>): { done: number; total: number; next_step: unknown; complete: boolean; active_room_key: string | null; representation_state: string };
export function runGazaRecoveryRoomPlayable(opts?: { learnerId?: string; now?: string }): Record<string, unknown>;

export const UX01_PACKET_REQUIREMENT_ID: 'UX-01';
export const HOME_VISITOR_JOURNEY_ID: string;
export const HOME_THRESHOLD: 'home-yard';
export const HOME_LIVING: 'home-living';
export const HOME_PRIVATE_ROOMS: readonly ['home-media', 'home-office', 'home-bedroom'];
export function createHomeSession(input?: { ownerId?: string; now?: string }): Record<string, unknown>;
export function arriveHome(session: Record<string, unknown>, input?: { actorId?: string }): Record<string, unknown>;
export function grantLivingVisit(session: Record<string, unknown>, input?: { ownerId?: string; visitorId?: string; now?: string }): Record<string, unknown>;
export function grantPrivateRoomVisit(session: Record<string, unknown>, input?: { ownerId?: string; visitorId?: string; roomId?: string; now?: string }): Record<string, unknown>;
export function enterHomeRoom(session: Record<string, unknown>, input?: { actorId?: string; roomId?: string; bypassPrivate?: boolean }): Record<string, unknown>;
export function performHomeActivity(session: Record<string, unknown>, input?: { actorId?: string; roomId?: string; action?: string; body?: string; now?: string }): Record<string, unknown>;
export function readHomeArtifacts(session: Record<string, unknown>, input?: { actorId?: string }): Record<string, unknown>;
export function saveHomeSession(session: Record<string, unknown>, input?: { now?: string }): Record<string, unknown>;
export function resumeHomeSession(serialized: string | Record<string, unknown>, input?: { actorId?: string; now?: string }): Record<string, unknown>;
export function revokeVisit(session: Record<string, unknown>, input?: { ownerId?: string; visitorId?: string; now?: string }): Record<string, unknown>;
export function leaveHome(session: Record<string, unknown>, input?: { actorId?: string; now?: string }): Record<string, unknown>;

export const UX02_PACKET_REQUIREMENT_ID: 'UX-02';
export const CAMPUS_VISITOR_JOURNEY_ID: string;
export const CAMPUS_THRESHOLD: 'academic-center';
export const CAMPUS_COMMONS: readonly ['library', 'lecture-hall', 'atlas'];
export const CAMPUS_MEDIA: 'media-center';
export const CAMPUS_MY_WAIKE: 'my-waike';
export function createCampusShellSession(input?: { ownerId?: string; campusSlug?: string; now?: string }): Record<string, unknown>;
export function admitCampusVisitor(session: Record<string, unknown>, input?: { ownerId?: string; visitorId?: string; now?: string }): Record<string, unknown>;
export function grantStudyRoomVisit(session: Record<string, unknown>, input?: { ownerId?: string; visitorId?: string; roomId?: string; now?: string }): Record<string, unknown>;
export function enterCampusPlace(session: Record<string, unknown>, input?: { actorId?: string; placeId?: string; bypassGrant?: boolean }): Record<string, unknown>;
export function writeCampusToday(session: Record<string, unknown>, input?: { actorId?: string; body?: string; now?: string }): Record<string, unknown>;
export function readCampusToday(session: Record<string, unknown>, input?: { actorId?: string; subjectId?: string }): Record<string, unknown>;
export function performCampusMedia(session: Record<string, unknown>, input?: { actorId?: string; action?: string; now?: string }): Record<string, unknown>;
export function revokeCampusVisit(session: Record<string, unknown>, input?: { ownerId?: string; visitorId?: string; now?: string }): Record<string, unknown>;
export function leaveCampus(session: Record<string, unknown>, input?: { actorId?: string; now?: string }): Record<string, unknown>;

export const UX03_PACKET_REQUIREMENT_ID: 'UX-03';
export const WAIKE_LEARNER_SESSION_ID: string;
export const WAIKE_LEARNER_SESSION_SCHEMA: string;
export const WAIKE_SOURCE_REVISION: string;
export const WAIKE_SOURCE_TIP: '0c348cf';
export const WAIKE_CROSSWALK_SCHEMA: string;
export const WAIKE_CONSUMER_SUMMARY_ENDPOINT: string;
export function startWaikeLearnerSession(session: Record<string, unknown>, input?: Record<string, unknown>): Record<string, unknown>;
export function saveWaikeLearnerSession(session: Record<string, unknown>, input?: Record<string, unknown>): Record<string, unknown>;
export function returnFromWaikeLearnerSession(session: Record<string, unknown>, input?: Record<string, unknown>): Record<string, unknown>;
export function resumeWaikeLearnerSession(session: Record<string, unknown>, serialized: string | Record<string, unknown>, input?: Record<string, unknown>): Record<string, unknown>;

export const UX04_PACKET_REQUIREMENT_ID: 'UX-04';
export const GALLERY_VISITOR_JOURNEY_ID: string;
export const GALLERY_LOBBY: 'gallery-lobby';
export const GALLERY_PUBLIC_WINGS: readonly ['gallery-local', 'gallery-institution', 'gallery-exchange', 'gallery-public'];
export const GALLERY_MINE: 'gallery-mine';
export function createGalleryShellSession(input?: { ownerId?: string; now?: string }): Record<string, unknown>;
export function admitGalleryVisitor(session: Record<string, unknown>, input?: { ownerId?: string; visitorId?: string; now?: string }): Record<string, unknown>;
export function enterGalleryPlace(session: Record<string, unknown>, input?: { actorId?: string; placeId?: string; bypassGrant?: boolean }): Record<string, unknown>;
export function createGalleryDraft(session: Record<string, unknown>, input?: { actorId?: string; name?: string; mimeType?: string; body?: string; now?: string }): Record<string, unknown>;
export function publishGalleryDraft(session: Record<string, unknown>, input?: { actorId?: string; assetId?: string; wing?: string; confirmed?: boolean; now?: string }): Record<string, unknown>;
export function browseGalleryWing(session: Record<string, unknown>, input?: { actorId?: string; wingId?: string }): Record<string, unknown>;
export function readMyGalleryAssets(session: Record<string, unknown>, input?: { actorId?: string }): Record<string, unknown>;
export function saveGallerySession(session: Record<string, unknown>, input?: { now?: string }): Record<string, unknown>;
export function resumeGallerySession(serialized: string | Record<string, unknown>, input?: { actorId?: string; now?: string }): Record<string, unknown>;
export function revokeGalleryVisit(session: Record<string, unknown>, input?: { ownerId?: string; visitorId?: string; now?: string }): Record<string, unknown>;
export function leaveGallery(session: Record<string, unknown>, input?: { actorId?: string; now?: string }): Record<string, unknown>;

export const UX05_PACKET_REQUIREMENT_ID: 'UX-05';
export const INTEGRATED_VISITOR_SHELL_ID: string;
export const SHELL_REALMS: readonly ['home', 'campus', 'gallery'];
export function createIntegratedVisitorShell(input?: { ownerId?: string; campusSlug?: string; now?: string }): Record<string, unknown>;
export function startIntegratedVisitorShell(session: Record<string, unknown>, input?: { actorId?: string; now?: string }): Record<string, unknown>;
export function grantIntegratedHomeLiving(session: Record<string, unknown>, input?: { ownerId?: string; visitorId?: string; now?: string }): Record<string, unknown>;
export function grantIntegratedCampusCommons(session: Record<string, unknown>, input?: { ownerId?: string; visitorId?: string; now?: string }): Record<string, unknown>;
export function grantIntegratedGalleryCommons(session: Record<string, unknown>, input?: { ownerId?: string; visitorId?: string; now?: string }): Record<string, unknown>;
export function transitionIntegratedRealm(session: Record<string, unknown>, input?: { actorId?: string; toRealm?: string; recordHistory?: boolean; now?: string }): Record<string, unknown>;
export function navigateIntegratedPlace(session: Record<string, unknown>, input?: { actorId?: string; placeId?: string; recordHistory?: boolean; now?: string }): Record<string, unknown>;
export function goBackIntegratedShell(session: Record<string, unknown>, input?: { actorId?: string; now?: string }): Record<string, unknown>;
export function startIntegratedWaikeLearnerSession(session: Record<string, unknown>, input?: Record<string, unknown>): Record<string, unknown>;
export function saveIntegratedWaikeLearnerSession(session: Record<string, unknown>, input?: Record<string, unknown>): Record<string, unknown>;
export function returnIntegratedWaikeLearnerSession(session: Record<string, unknown>, input?: Record<string, unknown>): Record<string, unknown>;
export function resumeIntegratedWaikeLearnerSession(session: Record<string, unknown>, serialized: string | Record<string, unknown>, input?: Record<string, unknown>): Record<string, unknown>;
export function browseIntegratedGalleryWing(session: Record<string, unknown>, input?: Record<string, unknown>): Record<string, unknown>;
export function saveIntegratedVisitorShell(session: Record<string, unknown>, input?: { now?: string }): Record<string, unknown>;
export function resumeIntegratedVisitorShell(serialized: string | Record<string, unknown>, input?: { actorId?: string; now?: string }): Record<string, unknown>;

export const LOCAL_MLV_LEARNING_HOST_ID: string;
export const LOCAL_MLV_LEARNING_STORE_SCHEMA: string;
export const LOCAL_MLV_ASSIGNMENT_PROGRESS_SCHEMA: string;
export const LOCAL_MLV_TRACK_ENROLLMENT_SCHEMA: string;
export const LOCAL_MLV_GRADEBOOK_ROW_SCHEMA: string;
export const LOCAL_MLV_TRACK_GRADEBOOK_CATALOG_TRACK_ID: string;
export const LOCAL_MLV_LEARNING_DEFAULT_PORT: number;
export function listSubmittedTrackAssignmentProgress(
  record: Record<string, unknown>,
  digitalRcCourseId: string,
): Record<string, unknown>[];
export function deriveGradebookRow(input: {
  learnerId: string;
  assignmentId: string;
  progress: Record<string, unknown> | null;
}): Record<string, unknown> | null;
export function resolveRepoRoot(input?: { repoRoot?: string }): string;
export function resolveWaikeOpsRoot(repoRoot: string, override?: string): string | null;
export function resolveWaikeOpsCanonicalMainRoot(repoRoot: string): string | null;
export function resolveWaikeOpsFallbackRoot(repoRoot: string): string | null;
export function resolveWaikeOpsRootForCourse(repoRoot: string, courseId: string, override?: string): string | null;
export function readWorktreeHeadSha(repoPath: string | null): string | null;
export function inspectWaikeOpsFallback(repoRoot: string): { root: string | null; head: string | null; pin: string; matches: boolean };
export const WAIKE_OPS_FALLBACK_PIN_SHA: string;
export const WAIKE_FALLBACK_ONLY_CATALOG_IDS: readonly string[];
export function waikeCourseDirectoryPresent(waikeOpsRoot: string | null, courseId: string): boolean;
export function loadPathwayCrosswalk(repoRoot: string): Record<string, unknown>;
export function listWaikeAssignments(waikeOpsRoot: string | null, digitalRcCourseId: string): Record<string, unknown>;
export function listWaikeLessons(waikeOpsRoot: string | null, digitalRcCourseId: string): Record<string, unknown>;
export class FileLearningSessionStore {
  constructor(storeDir: string);
  read(learnerId: string): Record<string, unknown> | null;
  write(record: Record<string, unknown>): Record<string, unknown>;
}
export class LocalMlvLearningHost {
  constructor(options?: Record<string, unknown>);
  signIn(input: { learnerId?: string; instructorId?: string; localSecret?: string; accountId?: string; accountSecret?: string; accessToken?: string; campusSlug?: string; now?: string; sessionTtlMs?: number }): Record<string, unknown>;
  provisionServerAccount(input?: Record<string, unknown>): Record<string, unknown>;
  signOut(token: string | null, input?: { now?: string }): Record<string, unknown>;
  expireSession(token: string): Record<string, unknown>;
  revokeAccount(accountId: string, input?: { now?: string }): Record<string, unknown>;
  requireLearner(token: string | null): Record<string, unknown>;
  walkOwnerToMyWaike(record: Record<string, unknown>, input?: { now?: string }): Record<string, unknown>;
  startLearnerTrack(token: string, input: { catalogTrackId?: string; now?: string }): Record<string, unknown>;
  startAssignment(token: string, input: { assignmentId?: string; now?: string }): Record<string, unknown>;
  saveAssignmentDraft(token: string, input: { assignmentId?: string; draft?: string; now?: string }): Record<string, unknown>;
  readTrackEnrollment(token: string, input?: { requesterId?: string }): Record<string, unknown>;
  listTrackCatalog(token: string): Record<string, unknown>;
  readLessonBody(token: string, input: { lessonId?: string }): Record<string, unknown>;
  submitAssignment(token: string, input: { assignmentId?: string; draft?: string; now?: string }): Record<string, unknown>;
  writeInstructorFeedback(token: string, input: { targetLearnerId?: string; assignmentId?: string; feedback?: string; now?: string }): Record<string, unknown>;
  writeInstructorAssessment(token: string, input: { targetLearnerId?: string; assignmentId?: string; score?: number; note?: string; now?: string }): Record<string, unknown>;
  readAssignmentProgress(token: string, input: { assignmentId?: string; requesterId?: string }): Record<string, unknown>;
  readLearnerAssignmentReview(token: string, input: { assignmentId?: string; requesterId?: string }): Record<string, unknown>;
  readInstructorAssessmentView(token: string, input: { targetLearnerId?: string; assignmentId?: string }): Record<string, unknown>;
  readInstructorAssessmentCorrectionAudit(token: string, input: { targetLearnerId?: string; assignmentId?: string }): Record<string, unknown>;
  correctInstructorAssessment(token: string, input: { targetLearnerId?: string; assignmentId?: string; score?: number; note?: string; previousScore?: number; previousNote?: string; now?: string }): Record<string, unknown>;
  readGradebookRow(token: string, input: { assignmentId?: string; requesterId?: string }): Record<string, unknown>;
  readTrackGradebook(token: string, input?: { requesterId?: string; targetLearnerId?: string }): Record<string, unknown>;
  createPrivateProject(token: string, input?: { title?: string; body?: string; now?: string; learnerId?: string; homeOwnerId?: string }): Record<string, unknown>;
  listPrivateProjects(token: string, input?: { learnerId?: string; homeOwnerId?: string }): Record<string, unknown>;
  readPrivateProject(token: string, input?: { projectId?: string; learnerId?: string; homeOwnerId?: string }): Record<string, unknown>;
  sharePrivateProject(token: string, input?: { projectId?: string; recipientLearnerId?: string; learnerId?: string; now?: string }): Record<string, unknown>;
  reloadAfterRestart(token: string, input?: { now?: string }): Record<string, unknown>;
}
export function createLocalMlvLearningHost(options?: Record<string, unknown>): LocalMlvLearningHost;
export function localLearningHealth(host: LocalMlvLearningHost): Record<string, unknown>;
export function createLocalMlvLearningHttpServer(host: LocalMlvLearningHost): import('node:http').Server;
export function startLocalMlvLearningServer(host: LocalMlvLearningHost, input?: { port?: number; hostName?: string }): Promise<{ server: import('node:http').Server; port: number; baseUrl: string }>;
/** Development-only navigation hint; never production account ownership. */
export function suggestLocalLearningLearnerId(campusActorId: unknown): string;
export function localMlvLearningIdentityBoundary(): { mode: 'development-only'; note: string };
export const DEFAULT_INSTRUCTOR_ASSESS_NOTE: string;
export const DEFAULT_RETURN_NOTE: string;
export const DEFAULT_FEEDBACK_NOTE: string;
export interface ClearedProtectedLearnerUiState {
  catalog: null;
  selectedLessonId: string;
  selectedAssignmentId: string;
  lessonHtml: string;
  assignmentHtml: string;
  draft: string;
  progress: null;
  review: null;
  gradebookRow: null;
  instructorGradebook: null;
  audit: null;
  assessScore: string;
  assessNote: string;
  returnNote: string;
  feedbackNote: string;
}
export interface ProtectedUiSession { token?: string | null }
export function createClearedProtectedLearnerUiState(): ClearedProtectedLearnerUiState;
export function learnerHasProtectedSession(session: ProtectedUiSession | null | undefined): boolean;
export function instructorHasProtectedSession(session: ProtectedUiSession | null | undefined): boolean;
export function shouldRenderLearnerProtectedSurfaces(session: ProtectedUiSession | null | undefined): boolean;
export function shouldRenderInstructorProtectedSurfaces(session: ProtectedUiSession | null | undefined): boolean;
export const DEFAULT_LOCAL_MLV_LEARNING_BASE: string;
export class LocalMlvLearningClient {
  constructor(baseUrl?: string);
  health(): Promise<{ ok: boolean; status: number; body: Record<string, unknown> }>;
  signIn(input: { learnerId?: string; instructorId?: string; localSecret?: string; accountId?: string; accountSecret?: string; accessToken?: string; campusSlug?: string; now?: string; sessionTtlMs?: number }): Promise<{ ok: boolean; status: number; body: Record<string, unknown> }>;
  signOut(token: string): Promise<{ ok: boolean; status: number; body: Record<string, unknown> }>;
  walkMyWaike(token: string, input: { now?: string }): Promise<{ ok: boolean; status: number; body: Record<string, unknown> }>;
  startTrack(token: string, input?: { catalogTrackId?: string; now?: string }): Promise<{ ok: boolean; status: number; body: Record<string, unknown> }>;
  catalog(token: string): Promise<{ ok: boolean; status: number; body: Record<string, unknown> }>;
  enrollment(token: string, input?: { requesterId?: string }): Promise<{ ok: boolean; status: number; body: Record<string, unknown> }>;
  lessonBody(token: string, lessonId: string): Promise<{ ok: boolean; status: number; body: Record<string, unknown> }>;
  assignmentBody(token: string, assignmentId: string): Promise<{ ok: boolean; status: number; body: Record<string, unknown> }>;
  startAssignment(token: string, input: { assignmentId?: string; now?: string }): Promise<{ ok: boolean; status: number; body: Record<string, unknown> }>;
  saveDraft(token: string, input: { assignmentId?: string; draft?: string; now?: string }): Promise<{ ok: boolean; status: number; body: Record<string, unknown> }>;
  submit(token: string, input: { assignmentId?: string; draft?: string; now?: string }): Promise<{ ok: boolean; status: number; body: Record<string, unknown> }>;
  progress(token: string, assignmentId: string): Promise<{ ok: boolean; status: number; body: Record<string, unknown> }>;
  learnerReview(token: string, assignmentId: string): Promise<{ ok: boolean; status: number; body: Record<string, unknown> }>;
  trackGradebook(token: string, input?: { targetLearnerId?: string }): Promise<{ ok: boolean; status: number; body: Record<string, unknown> }>;
  instructorFeedback(token: string, body: Record<string, unknown>): Promise<{ ok: boolean; status: number; body: Record<string, unknown> }>;
  instructorReturn(token: string, body: Record<string, unknown>): Promise<{ ok: boolean; status: number; body: Record<string, unknown> }>;
  instructorAssessment(token: string, body: Record<string, unknown>): Promise<{ ok: boolean; status: number; body: Record<string, unknown> }>;
  instructorAudit(token: string, input: { targetLearnerId: string; assignmentId: string }): Promise<{ ok: boolean; status: number; body: Record<string, unknown> }>;
  createPrivateProject(token: string, input: { title?: string; body?: string; now?: string }): Promise<{ ok: boolean; status: number; body: Record<string, unknown> }>;
  listPrivateProjects(token: string): Promise<{ ok: boolean; status: number; body: Record<string, unknown> }>;
  readPrivateProject(token: string, projectId: string): Promise<{ ok: boolean; status: number; body: Record<string, unknown> }>;
  sharePrivateProject(token: string, input: { projectId?: string; recipientLearnerId?: string; now?: string }): Promise<{ ok: boolean; status: number; body: Record<string, unknown> }>;
  get(path: string, token?: string | null): Promise<{ ok: boolean; status: number; body: Record<string, unknown> }>;
  post(path: string, payload?: Record<string, unknown>, token?: string | null): Promise<{ ok: boolean; status: number; body: Record<string, unknown> }>;
}
export function escapeHtml(text: string): string;
export function renderSanitizedMarkdown(markdown: string | null): { html: string; escapedRaw: boolean };
export function buildWaikePathwayInventory(input: { repoRoot: string; waikeOpsRoot: string | null; crosswalk: Record<string, unknown> }): Array<Record<string, unknown>>;
export function loadCrosswalkFromRepo(repoRoot: string): Record<string, unknown>;
