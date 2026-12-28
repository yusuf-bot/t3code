// oxlint-disable effecttsgo/node-builtin-import -- Reads local OpenCode YAML agent definitions from ~/.config/opencode/agents.
import * as NodeFS from "node:fs";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";

import { AuthOrchestrationOperateScope, AuthOrchestrationReadScope } from "@t3tools/contracts/auth";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as HttpRouter from "effect/http/HttpRouter";
import * as HttpServerRequest from "effect/http/HttpServerRequest";
import * as HttpServerResponse from "effect/http/HttpServerResponse";

import * as EnvironmentAuth from "../auth/EnvironmentAuth.ts";

export interface AgentPermissionRule {
  action: string;
  resource: string;
  effect: "allow" | "deny" | "ask";
}

export interface AgentDefinition {
  readonly id: string;
  readonly mode: "primary" | "subagent" | "all";
  readonly model: string | null;
  readonly description: string;
  readonly permissions: ReadonlyArray<AgentPermissionRule>;
  readonly systemPrompt: string;
  readonly filePath: string;
}

const AGENTS_DIR = NodePath.join(NodeOS.homedir(), ".config", "opencode", "agents");
const STATE_FILE = NodePath.join(NodeOS.homedir(), ".t3", "userdata", "active-agent.json");

function parseFrontmatter(raw: string): {
  mode: "primary" | "subagent" | "all";
  model: string | null;
  description: string;
  permissions: AgentPermissionRule[];
  body: string;
} {
  const normalized = raw.replace(/\r\n/g, "\n");
  if (!normalized.startsWith("---\n")) {
    return {
      mode: "primary",
      model: null,
      description: "",
      permissions: [],
      body: normalized.trim(),
    };
  }
  const endIdx = normalized.indexOf("\n---\n", 4);
  if (endIdx < 0) {
    return {
      mode: "primary",
      model: null,
      description: "",
      permissions: [],
      body: normalized.trim(),
    };
  }
  const yaml = normalized.slice(4, endIdx);
  const body = normalized.slice(endIdx + 5).trim();

  let mode: "primary" | "subagent" | "all" = "primary";
  let model: string | null = null;
  let description = "";
  const permissions: AgentPermissionRule[] = [];
  let inPermissions = false;
  let currentPerm: {
    action?: string;
    resource?: string;
    effect?: "allow" | "deny" | "ask";
  } | null = null;

  const flushPerm = () => {
    if (currentPerm?.action) {
      permissions.push({
        action: currentPerm.action,
        resource: currentPerm.resource ?? "*",
        effect: currentPerm.effect ?? "allow",
      });
    }
    currentPerm = null;
  };

  for (const line of yaml.split("\n")) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;

    if (trimmed === "permissions:") {
      inPermissions = true;
      continue;
    }

    if (inPermissions && line.startsWith("  - ")) {
      flushPerm();
      const [k, ...rest] = trimmed.slice(2).split(":");
      const v = rest
        .join(":")
        .trim()
        .replace(/^["']|["']$/g, "");
      currentPerm = {};
      if (k === "action") currentPerm.action = v;
      else if (k === "resource") currentPerm.resource = v;
      else if (k === "effect" && (v === "allow" || v === "deny" || v === "ask")) {
        currentPerm.effect = v;
      }
      continue;
    }

    if (inPermissions && line.startsWith("    ") && currentPerm) {
      const [k, ...rest] = trimmed.split(":");
      const v = rest
        .join(":")
        .trim()
        .replace(/^["']|["']$/g, "");
      if (k === "action") currentPerm.action = v;
      else if (k === "resource") currentPerm.resource = v;
      else if (k === "effect" && (v === "allow" || v === "deny" || v === "ask")) {
        currentPerm.effect = v;
      }
      continue;
    }

    if (!line.startsWith(" ")) {
      inPermissions = false;
      flushPerm();
      const [k, ...rest] = trimmed.split(":");
      const v = rest
        .join(":")
        .trim()
        .replace(/^["']|["']$/g, "");
      if (k === "mode" && (v === "primary" || v === "subagent" || v === "all")) mode = v;
      else if (k === "model") model = v || null;
      else if (k === "description") description = v;
    }
  }
  flushPerm();

  return { mode, model, description, permissions, body };
}

export function loadAgentsFromDisk(): ReadonlyArray<AgentDefinition> {
  if (!NodeFS.existsSync(AGENTS_DIR)) return [];
  const files = NodeFS.readdirSync(AGENTS_DIR)
    .filter((f) => f.endsWith(".md"))
    .sort();
  const result: AgentDefinition[] = [];
  for (const file of files) {
    try {
      const filePath = NodePath.join(AGENTS_DIR, file);
      const raw = NodeFS.readFileSync(filePath, "utf8");
      const parsed = parseFrontmatter(raw);
      result.push({
        id: file.slice(0, -3),
        mode: parsed.mode,
        model: parsed.model,
        description: parsed.description,
        permissions: parsed.permissions,
        systemPrompt: parsed.body,
        filePath,
      });
    } catch {
      // Skip unreadable agent file.
    }
  }
  return result;
}

export function readActiveAgentId(): string {
  try {
    if (NodeFS.existsSync(STATE_FILE)) {
      const data = JSON.parse(NodeFS.readFileSync(STATE_FILE, "utf8")) as {
        activeAgentId?: string;
      };
      if (typeof data.activeAgentId === "string" && data.activeAgentId) return data.activeAgentId;
    }
  } catch {
    // Fall through to default.
  }
  return "orchestrator";
}

export function writeActiveAgentId(id: string): void {
  NodeFS.mkdirSync(NodePath.dirname(STATE_FILE), { recursive: true });
  NodeFS.writeFileSync(STATE_FILE, JSON.stringify({ activeAgentId: id }, null, 2) + "\n", "utf8");
}

export function getActiveAgent(): AgentDefinition | null {
  const id = readActiveAgentId();
  if (id === "default") return null;
  return loadAgentsFromDisk().find((a) => a.id === id) ?? null;
}

export function getActiveAgentSystemPromptAppend(): string | undefined {
  const agent = getActiveAgent();
  if (!agent) return undefined;
  const denies = agent.permissions
    .filter((p) => p.effect === "deny")
    .map((p) => `${p.action}(${p.resource})`);
  const lines = [
    `<active_agent id="${agent.id}" mode="${agent.mode}"${agent.model ? ` model="${agent.model}"` : ""}>`,
    agent.systemPrompt,
  ];
  if (denies.length > 0) {
    lines.push("", `ENFORCED DENY PERMISSIONS (never perform these actions): ${denies.join(", ")}`);
  }
  lines.push("</active_agent>");
  return lines.join("\n");
}

function isDirectLoopbackRequest(request: HttpServerRequest.HttpServerRequest): boolean {
  const source = request.source as {
    readonly socket?: { readonly remoteAddress?: string };
    readonly remoteAddress?: string;
  } | null;
  const peer = source?.socket?.remoteAddress ?? source?.remoteAddress ?? "";
  return (
    peer === "::1" ||
    peer === "::ffff:127.0.0.1" ||
    peer === "::ffff:7f00:1" ||
    /^127\./u.test(peer)
  );
}

const authorize = Effect.fn("extensions.agents.authorize")(function* (
  scope: typeof AuthOrchestrationReadScope | typeof AuthOrchestrationOperateScope,
) {
  const request = yield* HttpServerRequest.HttpServerRequest;
  const serverAuth = yield* EnvironmentAuth.EnvironmentAuth;
  const session = yield* serverAuth.authenticateHttpRequest(request);
  return session.scopes.includes(scope);
});

function isAuthorized(
  scope: typeof AuthOrchestrationReadScope | typeof AuthOrchestrationOperateScope,
) {
  return authorize(scope).pipe(Effect.orElseSucceed(() => false));
}

function jsonResponse(data: unknown, status = 200) {
  return HttpServerResponse.text(JSON.stringify(data), {
    status,
    contentType: "application/json",
    headers: { "Cache-Control": "no-store" },
  });
}

const getAgentsRoute = HttpRouter.add(
  "GET",
  "/api/extensions/agents",
  Effect.gen(function* () {
    const request = yield* HttpServerRequest.HttpServerRequest;
    if (!isDirectLoopbackRequest(request) && !(yield* isAuthorized(AuthOrchestrationReadScope))) {
      return jsonResponse({ error: "unauthorized" }, 401);
    }
    return jsonResponse({
      dir: AGENTS_DIR,
      activeAgentId: readActiveAgentId(),
      agents: loadAgentsFromDisk(),
    });
  }),
);

const selectAgentRoute = HttpRouter.add(
  "POST",
  "/api/extensions/agents/select",
  Effect.gen(function* () {
    const request = yield* HttpServerRequest.HttpServerRequest;
    if (
      !isDirectLoopbackRequest(request) &&
      !(yield* isAuthorized(AuthOrchestrationOperateScope))
    ) {
      return jsonResponse({ error: "unauthorized" }, 401);
    }
    const body = (yield* request.json.pipe(Effect.orElseSucceed(() => ({})))) as {
      agentId?: unknown;
    };
    const agentId =
      typeof body.agentId === "string" && body.agentId.trim()
        ? body.agentId.trim()
        : "orchestrator";
    writeActiveAgentId(agentId);
    return jsonResponse({
      ok: true,
      activeAgentId: agentId,
      agents: loadAgentsFromDisk(),
    });
  }),
);

export const layer = Layer.mergeAll(getAgentsRoute, selectAgentRoute);
