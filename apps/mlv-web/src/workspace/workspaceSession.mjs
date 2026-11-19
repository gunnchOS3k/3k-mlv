/** A new workspace identity invalidates earlier requests, including A -> B -> A. */
export function createWorkspaceSession() {
  let scope = Object.freeze({ ownerId: /** @type {string | null} */ (null) });
  return {
    /** @param {string | null} ownerId */
    transition(ownerId) {
      if (scope.ownerId === ownerId) return false;
      scope = Object.freeze({ ownerId });
      return true;
    },
    /** @param {string | null} ownerId */
    capture(ownerId) {
      return ownerId && scope.ownerId === ownerId ? scope : null;
    },
    /** @param {typeof scope | null} candidate */
    current(candidate) {
      return candidate !== null && candidate === scope;
    },
  };
}
