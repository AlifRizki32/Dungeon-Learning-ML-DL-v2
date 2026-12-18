import {
  handleHealthRequest,
  handleMethodNotAllowed,
} from '../../../src/server/mentorCore.js';
import type {
  MentorRuntimeEnv,
  PagesFunctionContext,
} from '../../../src/server/mentorCore.js';

export function onRequestGet(
  context: PagesFunctionContext<MentorRuntimeEnv>
): Response {
  return handleHealthRequest(context.env);
}

export function onRequest(): Response {
  return handleMethodNotAllowed(['GET']);
}
