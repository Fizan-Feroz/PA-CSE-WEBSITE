// GET/POST /api/content-review: the accuracy checklist of public claims (HOD and faculty only).
// It never changes the content itself, only the review marks in DATA_DIR/content-review.json.
import { isCoordinator, isTeachingStaff } from '../lib/accounts.mjs';
import { safeRecordActivity } from '../lib/activity.mjs';
import { overlayPublishedContent } from '../lib/pipeline.mjs';
import { hasForbiddenKeys } from '../lib/ops.mjs';
import {
  applyReviewMark,
  buildReviewList,
  findReviewable,
  parseReviewInput,
  REVIEW_FILE
} from '../lib/contentReview.mjs';
import { errorResponse, handleHandlerError, jsonResponse, parseJsonBody } from './http.mjs';

const EMPTY_STATE = { version: 1, marks: {} };

export function createContentReviewHandler({ auth, store, activity, pipeline, baseContent, now = () => Date.now() } = {}) {
  async function currentContent() {
    const published = await pipeline.getPublishedContent();
    return overlayPublishedContent(baseContent || {}, published.collections);
  }

  async function snapshot(content) {
    const state = await store.readJson(REVIEW_FILE, EMPTY_STATE);
    return buildReviewList(content || (await currentContent()), state);
  }

  return async function handleContentReview(request) {
    const { pathname } = new URL(request.url);
    if (pathname !== '/api/content-review') return errorResponse(404, 'API endpoint not found.');

    try {
      const caller = await auth(request);
      if (isCoordinator(caller) || !isTeachingStaff(caller)) {
        if (request.method === 'POST') {
          safeRecordActivity(activity, {
            actor: caller.username,
            action: 'content.review',
            result: 'denied',
            detail: 'forbidden'
          });
        }
        return errorResponse(403, 'Only the HOD and faculty can use the accuracy check.');
      }

      if (request.method === 'GET' || request.method === 'HEAD') {
        return jsonResponse(await snapshot());
      }
      if (request.method !== 'POST') return errorResponse(405, 'Method not allowed.');

      const body = await parseJsonBody(request, 8 * 1024);
      if (hasForbiddenKeys(body)) return errorResponse(400, 'Request contains forbidden property name.');
      const input = parseReviewInput(body);
      if (input.error) return errorResponse(400, input.error);

      const content = await currentContent();
      if (!findReviewable(content, input.collection, input.id)) {
        return errorResponse(404, 'That record is not on the public site any more. Refresh the list.');
      }

      const at = new Date(now()).toISOString();
      await store.updateJson(REVIEW_FILE, EMPTY_STATE, (state) =>
        applyReviewMark(state, { content, ...input, user: caller, at })
      );
      safeRecordActivity(activity, {
        actor: caller.username,
        action: 'content.review',
        target: `${input.collection}/${input.id}`,
        detail: input.note ? `status=${input.status}; note=${input.note}` : `status=${input.status}`
      });
      return jsonResponse(await snapshot(content));
    } catch (err) {
      return handleHandlerError(err);
    }
  };
}
