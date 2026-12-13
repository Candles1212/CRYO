// Backward-compatible endpoint: delegate to the canonical chat handlers.
import {
  GET as getChat,
  POST as postChat,
  PATCH as patchChat,
} from "../chat/route";

export async function GET(request: Request) {
  return getChat(request);
}

export async function POST(request: Request) {
  return postChat(request);
}

export async function PATCH(request: Request) {
  return patchChat(request);
}
