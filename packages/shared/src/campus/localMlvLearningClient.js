/**
 * Browser-safe fetch client for the local MLV learning host. Bearer tokens stay caller-owned (in memory).
 */

const LOCAL_MLV_LEARNING_UI_PORT = 3929;
export const DEFAULT_LOCAL_MLV_LEARNING_BASE = `http://127.0.0.1:${LOCAL_MLV_LEARNING_UI_PORT}`;

export class LocalMlvLearningClient {
  constructor(baseUrl = DEFAULT_LOCAL_MLV_LEARNING_BASE) {
    this.baseUrl = String(baseUrl || DEFAULT_LOCAL_MLV_LEARNING_BASE).replace(/\/$/, '');
  }

  async health() {
    try {
      const res = await fetch(`${this.baseUrl}/health`, { method: 'GET' });
      const body = await res.json().catch(() => ({}));
      return { ok: res.ok, status: res.status, body };
    } catch (error) {
      return { ok: false, status: 0, body: { reason: 'host_unavailable', message: error.message } };
    }
  }

  async signIn({
    learnerId,
    instructorId,
    localSecret,
    accountId,
    accountSecret,
    accessToken,
    campusSlug,
    now,
    sessionTtlMs,
  }) {
    const body = {
      learnerId,
      instructorId,
      localSecret,
      accountId,
      accountSecret,
      campusSlug,
      now,
      sessionTtlMs,
    };
    if (arguments[0] && Object.prototype.hasOwnProperty.call(arguments[0], 'accessToken')) {
      body.accessToken = accessToken;
    }
    return this.post('/api/v1/mlv/local-learning/sign-in', body);
  }

  async signOut(token) {
    return this.post('/api/v1/mlv/local-learning/sign-out', {}, token);
  }

  async walkMyWaike(token, { now }) {
    return this.post('/api/v1/mlv/local-learning/my-waike/walk', { now }, token);
  }

  async startTrack(token, { catalogTrackId = 'HARDWARE_ENGINEERING', now }) {
    return this.post('/api/v1/mlv/local-learning/waike/start-track', { catalogTrackId, now }, token);
  }

  async catalog(token) {
    return this.get('/api/v1/mlv/local-learning/track/catalog', token);
  }

  async enrollment(token, { requesterId } = {}) {
    const query = requesterId ? `?requesterId=${encodeURIComponent(requesterId)}` : '';
    return this.get(`/api/v1/mlv/local-learning/enrollment${query}`, token);
  }

  async lessonBody(token, lessonId) {
    return this.get(`/api/v1/mlv/local-learning/lessons/body?lessonId=${encodeURIComponent(lessonId)}`, token);
  }

  async assignmentBody(token, assignmentId) {
    return this.get(
      `/api/v1/mlv/local-learning/assignments/body?assignmentId=${encodeURIComponent(assignmentId)}`,
      token,
    );
  }

  async startAssignment(token, { assignmentId, now }) {
    return this.post('/api/v1/mlv/local-learning/assignments/start', { assignmentId, now }, token);
  }

  async saveDraft(token, { assignmentId, draft, now }) {
    return this.post('/api/v1/mlv/local-learning/assignments/save', { assignmentId, draft, now }, token);
  }

  async submit(token, { assignmentId, draft, now }) {
    return this.post('/api/v1/mlv/local-learning/assignments/submit', { assignmentId, draft, now }, token);
  }

  async progress(token, assignmentId) {
    return this.get(
      `/api/v1/mlv/local-learning/assignments/progress?assignmentId=${encodeURIComponent(assignmentId)}`,
      token,
    );
  }

  async learnerReview(token, assignmentId) {
    return this.get(
      `/api/v1/mlv/local-learning/assignments/learner-review?assignmentId=${encodeURIComponent(assignmentId)}`,
      token,
    );
  }

  async trackGradebook(token, { targetLearnerId } = {}) {
    const query = targetLearnerId
      ? `?targetLearnerId=${encodeURIComponent(targetLearnerId)}`
      : '';
    return this.get(`/api/v1/mlv/local-learning/gradebook/track${query}`, token);
  }

  async instructorFeedback(token, body) {
    return this.post('/api/v1/mlv/local-learning/assignments/instructor-feedback', body, token);
  }

  async instructorReturn(token, body) {
    return this.post('/api/v1/mlv/local-learning/assignments/return', body, token);
  }

  async instructorAssessment(token, body) {
    return this.post('/api/v1/mlv/local-learning/assignments/instructor-assessment', body, token);
  }

  async createPrivateProject(token, { title, body, now }) {
    return this.post('/api/v1/mlv/local-learning/home/office/projects', { title, body, now }, token);
  }

  async listPrivateProjects(token) {
    return this.get('/api/v1/mlv/local-learning/home/office/projects', token);
  }

  async readPrivateProject(token, projectId) {
    return this.get(
      `/api/v1/mlv/local-learning/home/office/projects?projectId=${encodeURIComponent(projectId)}`,
      token,
    );
  }

  async sharePrivateProject(token, { projectId, recipientLearnerId, now }) {
    return this.post('/api/v1/mlv/local-learning/home/office/projects/share', {
      projectId,
      recipientLearnerId,
      now,
    }, token);
  }

  async instructorAudit(token, { targetLearnerId, assignmentId }) {
    return this.get(
      `/api/v1/mlv/local-learning/assignments/instructor-assessment/audit?targetLearnerId=${encodeURIComponent(targetLearnerId)}&assignmentId=${encodeURIComponent(assignmentId)}`,
      token,
    );
  }

  async get(path, token) {
    try {
      const headers = {};
      if (token) headers.authorization = `Bearer ${token}`;
      const res = await fetch(`${this.baseUrl}${path}`, { headers });
      const body = await res.json().catch(() => ({ ok: false, reason: 'invalid_json' }));
      return { ok: res.ok && body.ok !== false, status: res.status, body };
    } catch (error) {
      return { ok: false, status: 0, body: { ok: false, reason: 'host_unavailable', message: error.message } };
    }
  }

  async post(path, payload, token) {
    try {
      const headers = { 'content-type': 'application/json' };
      if (token) headers.authorization = `Bearer ${token}`;
      const res = await fetch(`${this.baseUrl}${path}`, {
        method: 'POST',
        headers,
        body: JSON.stringify(payload ?? {}),
      });
      const body = await res.json().catch(() => ({ ok: false, reason: 'invalid_json' }));
      return { ok: res.ok && body.ok !== false, status: res.status, body };
    } catch (error) {
      return { ok: false, status: 0, body: { ok: false, reason: 'host_unavailable', message: error.message } };
    }
  }
}
