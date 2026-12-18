import {
  handleChatRequest,
  handleMethodNotAllowed,
} from '../src/server/mentorCore.js';

export async function POST(request: Request): Promise<Response> {
  return handleChatRequest(request, process.env);
}

export function GET(): Response {
  return handleMethodNotAllowed(['POST']);
}

export function PUT(): Response {
  return handleMethodNotAllowed(['POST']);
}

export function PATCH(): Response {
  return handleMethodNotAllowed(['POST']);
}

export function DELETE(): Response {
  return handleMethodNotAllowed(['POST']);
}
