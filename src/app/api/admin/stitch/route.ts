import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const ADMIN_EMAIL = "ahmedcottage@gmail.com";
const STITCH_MCP_URL = "https://stitch.googleapis.com/mcp";

type RpcResponse = {
  result?: Record<string, unknown>;
  error?: { code?: number; message?: string };
};

async function readRpc(response: Response): Promise<RpcResponse> {
  const body = await response.text();
  if (!response.ok) {
    throw new Error(`Stitch MCP returned HTTP ${response.status}.`);
  }

  const events = body
    .split(/\r?\n/)
    .filter((line) => line.startsWith("data:"))
    .map((line) => line.slice(5).trim())
    .filter(Boolean);

  const candidates = events.length ? events : [body];
  for (let index = candidates.length - 1; index >= 0; index -= 1) {
    try {
      const parsed = JSON.parse(candidates[index]) as RpcResponse;
      if (parsed.result || parsed.error) return parsed;
    } catch {
      // Ignore non-JSON SSE frames such as keep-alive comments.
    }
  }
  throw new Error("Stitch MCP returned an unreadable response.");
}

async function rpc(
  apiKey: string,
  method: string,
  params: Record<string, unknown>,
  sessionId?: string,
  id = 1,
) {
  const response = await fetch(STITCH_MCP_URL, {
    method: "POST",
    cache: "no-store",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json, text/event-stream",
      "X-Goog-Api-Key": apiKey,
      ...(sessionId ? { "Mcp-Session-Id": sessionId } : {}),
    },
    body: JSON.stringify({ jsonrpc: "2.0", id, method, params }),
  });
  const payload = await readRpc(response);
  if (payload.error) {
    throw new Error(payload.error.message || "Stitch MCP request failed.");
  }
  return { payload, sessionId: response.headers.get("mcp-session-id") || sessionId };
}

export async function GET() {
  const supabase = await createClient();
  const { data, error } = await supabase.auth.getUser();
  if (error || data.user?.email?.trim().toLowerCase() !== ADMIN_EMAIL) {
    return NextResponse.json({ error: "Admin access required." }, { status: 403 });
  }

  const apiKey = process.env.STITCH_API_KEY;
  if (!apiKey) {
    return NextResponse.json({ error: "STITCH_API_KEY is not configured on the server." }, { status: 503 });
  }

  try {
    const initialized = await rpc(apiKey, "initialize", {
      protocolVersion: "2025-06-18",
      capabilities: {},
      clientInfo: { name: "cryo-admin", version: "1.0.0" },
    });
    const sessionId = initialized.sessionId;

    await fetch(STITCH_MCP_URL, {
      method: "POST",
      cache: "no-store",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json, text/event-stream",
        "X-Goog-Api-Key": apiKey,
        ...(sessionId ? { "Mcp-Session-Id": sessionId } : {}),
      },
      body: JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" }),
    });

    const listed = await rpc(apiKey, "tools/list", {}, sessionId, 2);
    const tools = Array.isArray(listed.payload.result?.tools)
      ? (listed.payload.result.tools as Array<{ name?: string; description?: string }>)
      : [];

    let projectAccess = false;
    let projects: Array<{ id?: string; name?: string }> = [];
    let projectMessage = "Tool discovery succeeded. Project access has not been verified.";

    try {
      const projectResult = await rpc(apiKey, "tools/call", {
        name: "list_projects",
        arguments: {},
      }, listed.sessionId, 3);

      const content = Array.isArray(projectResult.payload.result?.content)
        ? projectResult.payload.result.content as Array<{ type?: string; text?: string }>
        : [];
      const textContent = content.filter((item) => item.type === "text" && item.text).map((item) => item.text!).join("\n");
      if (projectResult.payload.result?.isError) {
        projectMessage = textContent.slice(0, 400) || "Stitch accepted the connection but denied project access.";
      } else {
        projectAccess = true;
        try {
          const parsed = JSON.parse(textContent);
          const rows = Array.isArray(parsed) ? parsed : Array.isArray(parsed.projects) ? parsed.projects : [];
          projects = rows.slice(0, 30).map((project: { id?: string; name?: string }) => ({
            id: project.id,
            name: project.name,
          }));
          projectMessage = `Project listing succeeded. Showing up to 30 projects.`;
        } catch {
          projectMessage = textContent ? textContent.slice(0, 400) : "Project listing succeeded.";
        }
      }
    } catch (projectError) {
      projectMessage = projectError instanceof Error ? projectError.message.slice(0, 400) : "Project access could not be verified.";
    }

    return NextResponse.json({
      connected: true,
      projectAccess,
      toolCount: tools.length,
      tools: tools.map((tool) => tool.name).filter(Boolean),
      projectCount: projects.length,
      projects,
      message: projectMessage,
      checkedAt: new Date().toISOString(),
    }, { headers: { "Cache-Control": "no-store" } });
  } catch (cause) {
    const message = cause instanceof Error ? cause.message : "Stitch connection failed.";
    return NextResponse.json({
      connected: false,
      error: message.slice(0, 400),
      checkedAt: new Date().toISOString(),
    }, { status: 502, headers: { "Cache-Control": "no-store" } });
  }
}
