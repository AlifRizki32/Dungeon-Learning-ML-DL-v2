import {
  handleChatRequest,
  handleMethodNotAllowed,
} from '../../src/server/mentorCore.js';
import type {
  MentorRuntimeEnv,
  PagesFunctionContext,
} from '../../src/server/mentorCore.js';

export async function onRequestPost(
  context: PagesFunctionContext<MentorRuntimeEnv>
): Promise<Response> {
  return handleChatRequest(context.request, context.env);
}

export function onRequest(): Response {
  return handleMethodNotAllowed(['POST']);
}
