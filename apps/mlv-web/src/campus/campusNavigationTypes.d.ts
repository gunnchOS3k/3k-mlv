/** Runtime implementation: packages/shared/src/campus/campusWaikeTrackNavigation.js. */
declare module '@3k-mlv/campus/track-navigation' {
  export const LOCAL_MLV_CAMPUS_ROOM_CATALOG_TRACKS: Readonly<Record<string, string>>;
  export const LOCAL_MLV_CAMPUS_NAV_TRACK_SESSION_KEY: 'mlv.campus.active_room_catalog_track';
  export function isCampusCatalogTrackParam(catalogTrackId: string | null | undefined): boolean;
  export function parseCatalogTrackIdFromHash(hash?: string): string | null;
  export function catalogTrackIdForCampusRoom(roomKey: string | null | undefined): string | null;
  export function resolveCampusWaikeCatalogTrackId(input?: {
    hashTrackId?: string | null;
    enrolledCatalogTrackId?: string | null;
    roomCatalogTrackId?: string | null;
  }): string;
  export function buildAcademicCampusHash(input: {
    surface?: string;
    campus?: string | null;
    catalogTrackId?: string | null;
  }): string;
  export function appendTrackToWaikeCoursesDestination(destination: string, catalogTrackId: string | null | undefined): string;
}
