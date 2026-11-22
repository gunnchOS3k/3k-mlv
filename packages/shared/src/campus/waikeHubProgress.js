/** Reading bookmarks use the existing Hub sync lease/mutation/receipt protocol. */
export function safeWorkspaceBase(value) {
  const u = new URL(value);
  if (u.username || u.password || u.search || u.hash || (u.protocol !== 'https:' && !(u.protocol === 'http:' && ['127.0.0.1', 'localhost', '[::1]'].includes(u.hostname)))) throw new Error('School service address is not permitted');
  return u.href.replace(/\/$/, '');
}
function confirmedReceipt(receipt, mutation, actorId) {
  return receipt?.result === 'ok' && typeof receipt.receipt_id === 'string' && receipt.receipt_id
    && receipt.client_mutation_id === mutation.client_mutation_id && receipt.actor_id === actorId
    && receipt.site_id === mutation.site_id && receipt.section_id === mutation.section_id
    && receipt.entity_type === 'lesson_progress' && receipt.detail?.lesson_id === mutation.payload.lesson_id
    && receipt.detail?.pack_id === mutation.payload.pack_id && receipt.authoritative_revision > 0;
}
export function createWaikeHubProgress({ hubUrl, getToken, fetchImpl = globalThis.fetch, deviceId }) {
  const base = safeWorkspaceBase(hubUrl);
  async function request(auth, path, body) {
    if (!auth || getToken() !== auth) throw new Error('School session changed. Sign in again.');
    const response = await fetchImpl(base + path, { method: body ? 'POST' : 'GET', headers: { authorization: `Bearer ${auth}`, ...(body ? { 'content-type': 'application/json' } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
    const result = await response.json();
    if (!response.ok) throw Object.assign(new Error(result.detail || 'School service unavailable'), { status: response.status });
    if (getToken() !== auth) throw new Error('School session changed. Sign in again.');
    return result;
  }
  return {
    pull(sectionId) { return request(getToken(), `/api/v1/sync/pull?section_id=${encodeURIComponent(sectionId)}&since_revision=0`); },
    async save({ sectionId, siteId, actorId, document, scrollOffset, previous, pending }) {
      const auth = getToken();
      if (!auth || !actorId) throw new Error('School session changed. Sign in again.');
      const mutation = pending?.mutation ?? {
        client_mutation_id: crypto.randomUUID(), site_id: siteId, section_id: sectionId, device_id: deviceId,
        entity_type: 'lesson_progress', entity_id: document.id, base_revision: previous?.revision ?? 0, operation: 'upsert',
        payload: { pack_id: document.package_id, lesson_id: document.id, path: document.source_path,
          scroll_offset: Math.max(0, scrollOffset) }, local_sequence: Date.now(),
      };
      if (pending && (!pending.mutation || pending.actorId !== actorId || pending.hubUrl !== base ||
          mutation.device_id !== deviceId || mutation.site_id !== siteId || mutation.section_id !== sectionId ||
          mutation.entity_id !== document.id || mutation.payload.lesson_id !== document.id ||
          mutation.payload.pack_id !== document.package_id)) {
        throw new Error('Bookmark retry belongs to a different learner, device or course.');
      }
      try {
        if (!mutation.lease_id) {
          const lease = await request(auth, '/api/v1/sync/leases', { section_id: sectionId, device_id: deviceId, ttl_hours: 1 });
          if (!lease.lease_id || lease.user_id !== actorId || lease.site_id !== siteId ||
              lease.section_id !== sectionId || lease.device_id !== deviceId) {
            throw new Error('The school lease does not match this learner, device and course.');
          }
          mutation.lease_id = lease.lease_id;
        }
        let result;
        try { result = await request(auth, '/api/v1/sync/mutations', mutation); }
        catch (error) {
          if (error.status && error.status < 500) throw error;
          const recovered = await request(auth, `/api/v1/sync/receipts/${encodeURIComponent(mutation.client_mutation_id)}`);
          if (!confirmedReceipt(recovered, mutation, actorId)) throw new Error('Recovered bookmark receipt does not match this learner/work');
          result = { client_mutation_id: mutation.client_mutation_id, sync_status: 'acknowledged', ack_durable: true, receipt: recovered };
        }
        if (result.sync_status !== 'acknowledged' || result.ack_durable !== true || !confirmedReceipt(result.receipt, mutation, actorId)) throw new Error(`Bookmark not acknowledged: ${result.sync_status || 'missing receipt'}`);
        return { receipt: result, pending: null };
      } catch (error) {
        // Retry ownership is local only. The original mutation stays on the existing wire protocol.
        error.pending = { actorId, hubUrl: base, mutation };
        throw error;
      }
    },
  };
}
