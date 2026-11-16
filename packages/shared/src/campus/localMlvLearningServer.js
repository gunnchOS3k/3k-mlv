/**
 * Node HTTP entry for the local MLV learning host (not production).
 */

import { createServer } from 'node:http';
import { LOCAL_MLV_LEARNING_DEFAULT_PORT, localLearningHealth } from './localMlvLearningHost.js';

function readJson(req) {
  return new Promise((resolvePromise, reject) => {
    const chunks = [];
    req.on('data', (chunk) => chunks.push(chunk));
    req.on('end', () => {
      if (chunks.length === 0) {
        resolvePromise({});
        return;
      }
      try {
        resolvePromise(JSON.parse(Buffer.concat(chunks).toString('utf8')));
      } catch (error) {
        reject(error);
      }
    });
    req.on('error', reject);
  });
}

function bearerToken(req) {
  const header = req.headers.authorization || '';
  const match = /^Bearer\s+(.+)$/i.exec(header);
  return match ? match[1] : null;
}

function applyLocalDevCors(req, res) {
  const origin = req.headers.origin;
  if (origin && /^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/i.test(origin)) {
    res.setHeader('access-control-allow-origin', origin);
    res.setHeader('access-control-allow-methods', 'GET,POST,OPTIONS');
    res.setHeader('access-control-allow-headers', 'content-type, authorization');
    res.setHeader('vary', 'Origin');
  }
}

function officeStatus(result) {
  if (result.ok) return 200;
  if (['auth_required', 'session_expired', 'session_not_found', 'session_revoked'].includes(result.reason)) return 401;
  if ([
    'forged_learner_id',
    'forged_instructor_id',
    'private_project_denied',
    'recipient_not_authorized',
  ].includes(result.reason)) return 403;
  return 400;
}

function sendJson(res, status, body) {
  const payload = JSON.stringify(body);
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'content-length': Buffer.byteLength(payload),
  });
  res.end(payload);
}

export function createLocalMlvLearningHttpServer(host) {
  return createServer(async (req, res) => {
    try {
      const url = new URL(req.url || '/', 'http://127.0.0.1');
      applyLocalDevCors(req, res);
      if (req.method === 'OPTIONS') {
        res.writeHead(204);
        res.end();
        return;
      }
      if (req.method === 'GET' && url.pathname === '/health') {
        sendJson(res, 200, localLearningHealth(host));
        return;
      }
      if (req.method === 'POST' && url.pathname === '/api/v1/mlv/local-learning/sign-in') {
        const signInBody = await readJson(req);
        const signInInput = {
          learnerId: signInBody.learnerId,
          instructorId: signInBody.instructorId,
          localSecret: signInBody.localSecret,
          accountId: signInBody.accountId,
          accountSecret: signInBody.accountSecret,
          campusSlug: signInBody.campusSlug,
          now: signInBody.now,
          sessionTtlMs: signInBody.sessionTtlMs,
        };
        if (Object.prototype.hasOwnProperty.call(signInBody, 'accessToken')) {
          signInInput.accessToken = signInBody.accessToken;
        }
        const result = host.signIn(signInInput);
        sendJson(res, result.ok ? 200 : 401, result);
        return;
      }
      if (req.method === 'GET' && url.pathname === '/api/v1/mlv/waike/content') {
        res.setHeader('cache-control', 'no-store');
        if (req.headers.origin && !host.waikeHubAllowedOrigins?.includes(req.headers.origin)) {
          sendJson(res, 403, { ok: false, reason: 'workspace_origin_not_authorized' }); return;
        }
        if (!host.waikeHubContent) {
          sendJson(res, 503, { ok: false, reason: 'waike_content_service_unavailable' }); return;
        }
        const result = await host.waikeHubContent.handle({ authorization: req.headers.authorization,
          sectionId: url.searchParams.get('section_id'), kind: url.searchParams.get('kind'), id: url.searchParams.get('id') });
        sendJson(res, result.status, result.body); return;
      }
      const token = bearerToken(req);
      if (token && (url.searchParams.get('learnerId') || url.searchParams.get('instructorId'))) {
        const forged = host.denyForgedClaims(token, {
          learnerId: url.searchParams.get('learnerId') || undefined,
          instructorId: url.searchParams.get('instructorId') || undefined,
        });
        if (forged) {
          sendJson(res, 403, forged);
          return;
        }
      }
      if (req.method === 'POST' && url.pathname === '/api/v1/mlv/local-learning/sign-out') {
        const result = host.signOut(token);
        sendJson(res, result.ok ? 200 : 403, result);
        return;
      }
      if (req.method === 'POST' && url.pathname === '/api/v1/mlv/local-learning/my-waike/walk') {
        const auth = host.requireLearner(token);
        if (!auth.ok) {
          sendJson(res, 401, auth);
          return;
        }
        const body = await readJson(req);
        const forgedBody = host.denyForgedClaims(token, body);
        if (forgedBody) {
          sendJson(res, 403, forgedBody);
          return;
        }
        const result = host.walkOwnerToMyWaike(auth.record, { now: body.now });
        sendJson(res, result.ok ? 200 : 403, result);
        return;
      }
      if (req.method === 'POST' && url.pathname === '/api/v1/mlv/local-learning/waike/start-track') {
        const body = await readJson(req);
        const forgedBody = host.denyForgedClaims(token, body);
        if (forgedBody) {
          sendJson(res, 403, forgedBody);
          return;
        }
        const result = host.startLearnerTrack(token, {
          catalogTrackId: body.catalogTrackId,
          now: body.now,
        });
        sendJson(res, result.ok ? 200 : 403, result);
        return;
      }
      if (req.method === 'POST' && url.pathname === '/api/v1/mlv/local-learning/assignments/start') {
        const body = await readJson(req);
        const forgedBody = host.denyForgedClaims(token, body);
        if (forgedBody) {
          sendJson(res, 403, forgedBody);
          return;
        }
        const result = host.startAssignment(token, {
          assignmentId: body.assignmentId,
          now: body.now,
        });
        sendJson(res, result.ok ? 200 : 403, result);
        return;
      }
      if (req.method === 'POST' && url.pathname === '/api/v1/mlv/local-learning/assignments/save') {
        const body = await readJson(req);
        const forgedBody = host.denyForgedClaims(token, body);
        if (forgedBody) {
          sendJson(res, 403, forgedBody);
          return;
        }
        const result = host.saveAssignmentDraft(token, {
          assignmentId: body.assignmentId,
          draft: body.draft,
          now: body.now,
        });
        sendJson(res, result.ok ? 200 : 403, result);
        return;
      }
      if (req.method === 'GET' && url.pathname === '/api/v1/mlv/local-learning/enrollment') {
        const requesterId = url.searchParams.get('requesterId');
        const result = host.readTrackEnrollment(token, { requesterId });
        sendJson(res, result.ok ? 200 : 403, result);
        return;
      }
      if (req.method === 'GET' && url.pathname === '/api/v1/mlv/local-learning/track/catalog') {
        const result = host.listTrackCatalog(token);
        sendJson(res, result.ok ? 200 : 403, result);
        return;
      }
      if (req.method === 'GET' && url.pathname === '/api/v1/mlv/local-learning/lessons/body') {
        const lessonId = url.searchParams.get('lessonId');
        const result = host.readLessonBody(token, { lessonId });
        if (result.ok) {
          sendJson(res, 200, result);
          return;
        }
        const status = result.reason === 'auth_required' || result.reason === 'session_not_found'
          ? 403
          : result.reason === 'track_not_enrolled'
            ? 403
            : result.reason === 'unknown_lesson' || result.reason === 'lesson_source_missing'
              ? 404
              : 403;
        sendJson(res, status, result);
        return;
      }
      if (req.method === 'GET' && url.pathname === '/api/v1/mlv/local-learning/assignments/body') {
        const assignmentId = url.searchParams.get('assignmentId');
        const result = host.readAssignmentBody(token, { assignmentId });
        if (result.ok) {
          sendJson(res, 200, result);
          return;
        }
        const status = result.reason === 'auth_required' || result.reason === 'session_not_found'
          ? 403
          : result.reason === 'track_not_enrolled'
            ? 403
            : result.reason === 'unknown_assignment' || result.reason === 'assignment_source_missing'
              ? 404
              : 403;
        sendJson(res, status, result);
        return;
      }
      if (req.method === 'GET' && url.pathname === '/api/v1/mlv/local-learning/assignments/progress') {
        const assignmentId = url.searchParams.get('assignmentId');
        const requesterId = url.searchParams.get('requesterId');
        const result = host.readAssignmentProgress(token, { assignmentId, requesterId });
        sendJson(res, result.ok ? 200 : 403, result);
        return;
      }
      if (req.method === 'POST' && url.pathname === '/api/v1/mlv/local-learning/assignments/submit') {
        const body = await readJson(req);
        const forgedBody = host.denyForgedClaims(token, body);
        if (forgedBody) {
          sendJson(res, 403, forgedBody);
          return;
        }
        const result = host.submitAssignment(token, {
          assignmentId: body.assignmentId,
          draft: body.draft,
          now: body.now,
        });
        sendJson(res, result.ok ? 200 : 403, result);
        return;
      }
      if (req.method === 'POST' && url.pathname === '/api/v1/mlv/local-learning/assignments/return') {
        const body = await readJson(req);
        const forgedBody = host.denyForgedClaims(token, body);
        if (forgedBody) {
          sendJson(res, 403, forgedBody);
          return;
        }
        const result = host.returnAssignmentForRevision(token, {
          targetLearnerId: body.targetLearnerId,
          assignmentId: body.assignmentId,
          note: body.note,
          now: body.now,
        });
        sendJson(res, result.ok ? 200 : 403, result);
        return;
      }
      if (req.method === 'POST' && url.pathname === '/api/v1/mlv/local-learning/assignments/instructor-feedback') {
        const body = await readJson(req);
        const forgedBody = host.denyForgedClaims(token, body);
        if (forgedBody) {
          sendJson(res, 403, forgedBody);
          return;
        }
        const result = host.writeInstructorFeedback(token, {
          targetLearnerId: body.targetLearnerId,
          assignmentId: body.assignmentId,
          feedback: body.feedback,
          now: body.now,
        });
        sendJson(res, result.ok ? 200 : 403, result);
        return;
      }
      if (req.method === 'POST' && url.pathname === '/api/v1/mlv/local-learning/assignments/instructor-assessment') {
        const body = await readJson(req);
        const forgedBody = host.denyForgedClaims(token, body);
        if (forgedBody) {
          sendJson(res, 403, forgedBody);
          return;
        }
        const result = host.writeInstructorAssessment(token, body);
        sendJson(res, result.ok ? 200 : 403, result);
        return;
      }
      if (req.method === 'GET' && url.pathname === '/api/v1/mlv/local-learning/assignments/learner-review') {
        const assignmentId = url.searchParams.get('assignmentId');
        const requesterId = url.searchParams.get('requesterId');
        const result = host.readLearnerAssignmentReview(token, { assignmentId, requesterId });
        if (result.ok) {
          sendJson(res, 200, result);
          return;
        }
        const status = result.reason === 'auth_required' || result.reason === 'session_not_found'
          ? 403
          : result.reason === 'track_not_enrolled' || result.reason === 'owner_required'
            || result.reason === 'submission_required'
            ? 403
            : result.reason === 'assignment_not_started'
              ? 404
              : 403;
        sendJson(res, status, result);
        return;
      }
      if (req.method === 'GET' && url.pathname === '/api/v1/mlv/local-learning/assignments/instructor-assessment/view') {
        const targetLearnerId = url.searchParams.get('targetLearnerId');
        const assignmentId = url.searchParams.get('assignmentId');
        const result = host.readInstructorAssessmentView(token, { targetLearnerId, assignmentId });
        if (result.ok) {
          sendJson(res, 200, result);
          return;
        }
        const status = result.reason === 'assessment_not_recorded' || result.reason === 'assignment_not_started'
          ? 404
          : 403;
        sendJson(res, status, result);
        return;
      }
      if (req.method === 'GET' && url.pathname === '/api/v1/mlv/local-learning/assignments/instructor-assessment/audit') {
        const targetLearnerId = url.searchParams.get('targetLearnerId');
        const assignmentId = url.searchParams.get('assignmentId');
        const result = host.readInstructorAssessmentCorrectionAudit(token, { targetLearnerId, assignmentId });
        if (result.ok) {
          sendJson(res, 200, result);
          return;
        }
        const status = result.reason === 'assessment_not_recorded' || result.reason === 'assignment_not_started'
          ? 404
          : 403;
        sendJson(res, status, result);
        return;
      }
      if (req.method === 'POST' && url.pathname === '/api/v1/mlv/local-learning/assignments/instructor-assessment/correct') {
        const body = await readJson(req);
        const forgedBody = host.denyForgedClaims(token, body);
        if (forgedBody) {
          sendJson(res, 403, forgedBody);
          return;
        }
        const result = host.correctInstructorAssessment(token, {
          ...body,
          previousScore: body.previous_score,
          previousNote: body.previous_note,
        });
        sendJson(res, result.ok ? 200 : 403, result);
        return;
      }
      if (req.method === 'GET' && url.pathname === '/api/v1/mlv/local-learning/gradebook/row') {
        const assignmentId = url.searchParams.get('assignmentId');
        const requesterId = url.searchParams.get('requesterId');
        const result = host.readGradebookRow(token, { assignmentId, requesterId });
        if (result.ok) {
          sendJson(res, 200, result);
          return;
        }
        const status = result.reason === 'auth_required' || result.reason === 'session_not_found'
          || result.reason === 'track_not_enrolled' || result.reason === 'owner_required'
          ? 403
          : 403;
        sendJson(res, status, result);
        return;
      }
      if (req.method === 'GET' && url.pathname === '/api/v1/mlv/local-learning/gradebook/track') {
        const requesterId = url.searchParams.get('requesterId');
        const targetLearnerId = url.searchParams.get('targetLearnerId');
        const result = host.readTrackGradebook(token, { requesterId, targetLearnerId });
        if (result.ok) {
          sendJson(res, 200, result);
          return;
        }
        const status = result.reason === 'auth_required' || result.reason === 'session_not_found'
          || result.reason === 'track_not_enrolled' || result.reason === 'owner_required'
          || result.reason === 'instructor_assessment_view_denied'
          ? 403
          : 403;
        sendJson(res, status, result);
        return;
      }
      if (req.method === 'POST' && url.pathname === '/api/v1/mlv/local-learning/home/office/projects') {
        const body = await readJson(req);
        const result = host.createPrivateProject(token, body);
        sendJson(res, officeStatus(result), result);
        return;
      }
      if (req.method === 'GET' && url.pathname === '/api/v1/mlv/local-learning/home/office/projects') {
        const claims = {
          learnerId: url.searchParams.get('learnerId') || undefined,
          instructorId: url.searchParams.get('instructorId') || undefined,
          homeOwnerId: url.searchParams.get('homeOwner') || url.searchParams.get('homeOwnerId') || undefined,
          projectId: url.searchParams.get('projectId') || undefined,
        };
        const result = claims.projectId
          ? host.readPrivateProject(token, claims)
          : host.listPrivateProjects(token, claims);
        sendJson(res, officeStatus(result), result);
        return;
      }
      if (req.method === 'POST' && url.pathname === '/api/v1/mlv/local-learning/home/office/projects/share') {
        const body = await readJson(req);
        const result = host.sharePrivateProject(token, body);
        sendJson(res, officeStatus(result), result);
        return;
      }
      if (req.method === 'POST' && url.pathname === '/api/v1/mlv/local-learning/reload') {
        const body = await readJson(req);
        const forgedBody = host.denyForgedClaims(token, body);
        if (forgedBody) {
          sendJson(res, 403, forgedBody);
          return;
        }
        const result = host.reloadAfterRestart(token, { now: body.now });
        sendJson(res, result.ok ? 200 : 403, result);
        return;
      }
      sendJson(res, 404, { ok: false, reason: 'not_found' });
    } catch (error) {
      sendJson(res, 500, { ok: false, reason: 'server_error', message: error.message });
    }
  });
}

export function startLocalMlvLearningServer(host, { port = LOCAL_MLV_LEARNING_DEFAULT_PORT, hostName = '127.0.0.1' } = {}) {
  const server = createLocalMlvLearningHttpServer(host);
  return new Promise((resolvePromise) => {
    server.listen(port, hostName, () => {
      const address = server.address();
      resolvePromise({
        server,
        port: typeof address === 'object' && address ? address.port : port,
        baseUrl: `http://${hostName}:${typeof address === 'object' && address ? address.port : port}`,
      });
    });
  });
}
