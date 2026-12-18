import {
  handleHealthRequest,
  handleMethodNotAllowed,
} from '../../src/server/mentorCore.js';

export function GET(): Response {
  return handleHealthRequest(process.env);
}

export function POST(): Response {
  return handleMethodNotAllowed(['GET']);
}
