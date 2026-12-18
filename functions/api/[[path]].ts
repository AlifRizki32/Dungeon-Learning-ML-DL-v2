import { handleApiNotFound } from '../../src/server/mentorCore.js';

export function onRequest(): Response {
  return handleApiNotFound();
}
