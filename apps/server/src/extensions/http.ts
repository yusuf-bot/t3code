import * as NodeCrypto from "node:crypto";
import * as NodeFs from "node:fs";
import * as NodeOs from "node:os";
import * as NodePath from "node:path";
import * as NodeUrl from "node:url";

import { AuthOrchestrationOperateScope, AuthOrchestrationReadScope } from "@t3tools/contracts/auth";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as HttpRouter from "effect/http/HttpRouter";
import * as HttpServerRequest from "effect/http/HttpServerRequest";
import * as HttpServerResponse from "effect/http/HttpServerResponse";

import * as EnvironmentAuth from "../auth/EnvironmentAuth.ts";

const ID_RE = /^[a-z0-9][a-z0-9_-]{0,63}$/;

export const BOT_MASCOT_IDS = [
  "A1", "B1", "D1", "E1", "F1", "G1", "H1", "H2", "I1", "J1",
  "K2", "L2", "M1", "N1", "O1", "P3", "Q1", "R3", "S2", "T1",
] as const;

export const PICKABLE_BOT_MASCOT_IDS = BOT_MASCOT_IDS.filter((id) => id !== "S2");

interface PluginManifest {
  id: string;
  name: string;
  version?: string;
  description?: string;
  icon?: string;
  type?: string;
  category?: string;
  categories?: string[];
  entrypoint?: string;
  refreshIntervalMs?: number;
  permissions?: string[];
  ui?: {
    sidebar?: boolean;
  };
}

interface PluginWidgetSnapshot {
  label: string;
  value: string;
  detail?: string;
  tone?: "ok" | "warning" | "danger" | "neutral";
  actions?: Array<{ id: string; label: string }>;
}

interface ApprovedPluginRecord {
  enabled: boolean;
  approvedFingerprint?: string;
}

interface ExtensionsStateFile {
  plugins: Record<string, ApprovedPluginRecord>;
  activeTheme?: string;
}

interface CachedSnapshot {
  fingerprint: string;
  at: number;
  data: PluginWidgetSnapshot | null;
  error: string | null;
}

interface BotManifest {
  id: string;
  name: string;
  agent?: string;
  avatar?: string;
  enabled?: boolean;
  status?: "idle" | "working" | "responded";
  schedule?: string;
  plugins?: string[];
  connectors?: string[];
  skills?: string[];
  category?: string;
  description?: string;
  watches?: string;
  does?: string;
  reports?: string;
}

interface OrcaBotTemplate {
  id: string;
  category: string;
  name: string;
  line: string;
  firstChat: string;
  mascot: string;
  watches: string;
  does: string;
  reports: string;
  connectors: string[];
  schedules: Array<{ id: string; when: string; what: string; rrule: string; prompt: string }>;
  events: Array<{ id: string; name: string; source: string; event: string; prompt: string }>;
  skills: string[];
  example: string[];
}

const CONTENT_PLUGIN_TYPES = new Set([
  "theme",
  "terminal-theme",
  "icon-theme",
  "syntax",
  "language-pack",
]);

const ORCA_PLUGIN_CATEGORIES = [
  { id: "all", label: "All" },
  { id: "themes", label: "Themes" },
  { id: "languages", label: "Languages" },
  { id: "translations", label: "Translations" },
  { id: "icons", label: "Icons" },
  { id: "editors", label: "Editors" },
  { id: "commands", label: "Commands & panels" },
  { id: "machines", label: "Remote/VMs" },
  { id: "agents", label: "Agents" },
  { id: "integrations", label: "Integrations" },
  { id: "games", label: "Games" },
];

const ORCA_PLUGIN_TEMPLATES = [
  { id: "theme", name: "App Theme", category: "themes", contentOnly: true, description: "Color palette and tokens for the app UI." },
  { id: "terminal-theme", name: "Terminal Theme", category: "themes", contentOnly: true, description: "ANSI colors and cursor theme for terminals." },
  { id: "icon-theme", name: "Icon Theme", category: "icons", contentOnly: true, description: "File and folder icon pack." },
  { id: "syntax", name: "Syntax Language", category: "languages", contentOnly: true, description: "Grammar and highlighting for a code language." },
  { id: "language-pack", name: "Language Pack", category: "translations", contentOnly: true, description: "Interface translations pack." },
  { id: "editor", name: "Custom Editor", category: "editors", contentOnly: false, description: "Viewer or editor for a custom file type." },
  { id: "panel", name: "Sidebar / View Panel", category: "commands", contentOnly: false, description: "Interactive HTML panel inside the workspace." },
  { id: "components", name: "UI Components", category: "commands", contentOnly: false, description: "Declarative cards, tables, and actions." },
  { id: "worker-panel", name: "Worker Panel", category: "integrations", contentOnly: false, description: "Background worker paired with a live view panel." },
  { id: "hook", name: "Event Hook", category: "agents", contentOnly: false, description: "Reacts to agent and workspace lifecycle events." },
];

const ORCA_THEME_PRESETS = [
  { id: "neutral-flat-light", name: "Neutral Flat (Light)", bg: "#f4f4f5", fg: "#18181b", accent: "#18181b", mode: "light" },
  { id: "neutral-flat-dark", name: "Neutral Flat (Dark)", bg: "#111113", fg: "#f4f4f5", accent: "#e4e4e7", mode: "dark" },
  { id: "default", name: "T3 Default", bg: "#09090b", fg: "#f4f4f5", accent: "#6366f1", mode: "dark" },
  { id: "orca-midnight", name: "Orca Midnight", bg: "#0b1020", fg: "#e2e8f0", accent: "#38bdf8", mode: "dark" },
  { id: "grove", name: "Grove", bg: "#0f1c17", fg: "#ecfdf5", accent: "#10b981", mode: "dark" },
  { id: "ember", name: "Ember", bg: "#1c120d", fg: "#fff7ed", accent: "#f97316", mode: "dark" },
  { id: "t3-chat", name: "T3 Chat", bg: "#1f1224", fg: "#fdf4ff", accent: "#d946ef", mode: "dark" },
  { id: "ocean-light", name: "Ocean Light", bg: "#f4f8fc", fg: "#0f172a", accent: "#0284c7", mode: "light" },
];

const BOT_TEMPLATES_PATH = NodePath.join(
  NodeOs.homedir(),
  "src/t3code/apps/server/src/extensions/orca-bot-templates.json",
);

let cachedBotTemplates: OrcaBotTemplate[] | null = null;
function loadOrcaBotTemplates(): OrcaBotTemplate[] {
  if (cachedBotTemplates) return cachedBotTemplates;
  try {
    cachedBotTemplates = JSON.parse(NodeFs.readFileSync(BOT_TEMPLATES_PATH, "utf8")) as OrcaBotTemplate[];
  } catch {
    cachedBotTemplates = [];
  }
  return cachedBotTemplates;
}

const snapshotCache = new Map<string, CachedSnapshot>();

function getT3Root(): string {
  return process.env.T3_HOME || NodePath.join(NodeOs.homedir(), ".t3");
}

function getPluginsDir(): string {
  return NodePath.join(getT3Root(), "plugins");
}

function getBotsDir(): string {
  return NodePath.join(getT3Root(), "bots");
}

function getStatePath(): string {
  return NodePath.join(getT3Root(), "extensions-state.json");
}

function readStateFile(): ExtensionsStateFile {
  const path = getStatePath();
  if (!NodeFs.existsSync(path)) return { plugins: {}, activeTheme: "default" };
  try {
    const parsed = JSON.parse(NodeFs.readFileSync(path, "utf8")) as Partial<ExtensionsStateFile>;
    return {
      plugins: parsed.plugins && typeof parsed.plugins === "object" ? parsed.plugins : {},
      activeTheme: typeof parsed.activeTheme === "string" ? parsed.activeTheme : "default",
    };
  } catch {
    return { plugins: {}, activeTheme: "default" };
  }
}

function writeStateFile(state: ExtensionsStateFile): void {
  const root = getT3Root();
  NodeFs.mkdirSync(root, { recursive: true });
  NodeFs.writeFileSync(getStatePath(), `${JSON.stringify(state, null, 2)}\n`, { mode: 0o600 });
}

function resolveInside(baseDir: string, relPath: string): string | null {
  const resolved = NodePath.resolve(baseDir, relPath);
  const rel = NodePath.relative(baseDir, resolved);
  if (rel.startsWith("..") || NodePath.isAbsolute(rel)) return null;
  return resolved;
}

function computeFingerprint(manifestRaw: string, entrypointRaw: string): string {
  return NodeCrypto.createHash("sha256")
    .update(manifestRaw)
    .update("\0")
    .update(entrypointRaw)
    .digest("hex")
    .slice(0, 16);
}

interface DiscoveredPlugin {
  manifest: PluginManifest;
  dir: string;
  entrypointPath: string | null;
  fingerprint: string;
}

function discoverPlugins(): DiscoveredPlugin[] {
  const dir = getPluginsDir();
  if (!NodeFs.existsSync(dir)) return [];
  const results: DiscoveredPlugin[] = [];
  for (const entry of NodeFs.readdirSync(dir, { withFileTypes: true })) {
    if (!entry.isDirectory() || !ID_RE.test(entry.name)) continue;
    const pluginDir = NodePath.join(dir, entry.name);
    const manifestPath = NodePath.join(pluginDir, "plugin.json");
    if (!NodeFs.existsSync(manifestPath)) continue;
    try {
      const manifestRaw = NodeFs.readFileSync(manifestPath, "utf8");
      const manifest = JSON.parse(manifestRaw) as PluginManifest;
      if (!manifest.id || !ID_RE.test(manifest.id)) continue;
      let entrypointPath: string | null = null;
      let entrypointRaw = "";
      if (manifest.entrypoint) {
        const candidate = resolveInside(pluginDir, manifest.entrypoint);
        if (candidate && NodeFs.existsSync(candidate)) {
          entrypointPath = candidate;
          entrypointRaw = NodeFs.readFileSync(candidate, "utf8");
        }
      }
      results.push({
        manifest,
        dir: pluginDir,
        entrypointPath,
        fingerprint: computeFingerprint(manifestRaw, entrypointRaw),
      });
    } catch {
      continue;
    }
  }
  return results.sort((a, b) => a.manifest.name.localeCompare(b.manifest.name));
}

async function loadPluginModule(entrypointPath: string, fingerprint: string) {
  const url = `${NodeUrl.pathToFileURL(entrypointPath).href}?fp=${fingerprint}`;
  return (await import(url)) as {
    run?: (ctx: { pluginDir: string }) => Promise<PluginWidgetSnapshot>;
    onAction?: (actionId: string, ctx: { pluginDir: string }) => Promise<PluginWidgetSnapshot>;
  };
}

async function evaluatePlugin(plugin: DiscoveredPlugin, force: boolean): Promise<CachedSnapshot> {
  const now = Date.now();
  const refreshMs = Math.max(2000, plugin.manifest.refreshIntervalMs ?? 15000);
  const cached = snapshotCache.get(plugin.manifest.id);
  if (!force && cached && cached.fingerprint === plugin.fingerprint && now - cached.at < refreshMs) {
    return cached;
  }
  if (!plugin.entrypointPath) {
    const empty: CachedSnapshot = { fingerprint: plugin.fingerprint, at: now, data: null, error: null };
    snapshotCache.set(plugin.manifest.id, empty);
    return empty;
  }
  try {
    const mod = await loadPluginModule(plugin.entrypointPath, plugin.fingerprint);
    if (typeof mod.run !== "function") {
      const next: CachedSnapshot = { fingerprint: plugin.fingerprint, at: now, data: null, error: "No run() export" };
      snapshotCache.set(plugin.manifest.id, next);
      return next;
    }
    const data = await mod.run({ pluginDir: plugin.dir });
    const next: CachedSnapshot = { fingerprint: plugin.fingerprint, at: now, data, error: null };
    snapshotCache.set(plugin.manifest.id, next);
    return next;
  } catch (err) {
    const next: CachedSnapshot = {
      fingerprint: plugin.fingerprint,
      at: now,
      data: null,
      error: err instanceof Error ? err.message : String(err),
    };
    snapshotCache.set(plugin.manifest.id, next);
    return next;
  }
}

function discoverBots() {
  const dir = getBotsDir();
  if (!NodeFs.existsSync(dir)) return [];
  const results = [];
  for (const entry of NodeFs.readdirSync(dir, { withFileTypes: true })) {
    if (!entry.isDirectory() || !ID_RE.test(entry.name)) continue;
    const botDir = NodePath.join(dir, entry.name);
    const botJsonPath = NodePath.join(botDir, "bot.json");
    if (!NodeFs.existsSync(botJsonPath)) continue;
    try {
      const manifest = JSON.parse(NodeFs.readFileSync(botJsonPath, "utf8")) as BotManifest;
      const soulPath = NodePath.join(botDir, "SOUL.md");
      const memoryPath = NodePath.join(botDir, "MEMORY.md");
      results.push({
        id: manifest.id || entry.name,
        name: manifest.name || entry.name,
        agent: manifest.agent || "antigravity",
        avatar: manifest.avatar || "mascot:A1",
        enabled: manifest.enabled ?? true,
        status: manifest.status || (manifest.enabled === false ? "idle" : "responded"),
        schedule: manifest.schedule || "",
        plugins: Array.isArray(manifest.plugins) ? manifest.plugins : [],
        connectors: Array.isArray(manifest.connectors) ? manifest.connectors : [],
        skills: Array.isArray(manifest.skills) ? manifest.skills : [],
        category: manifest.category || "personal",
        description: manifest.description || "",
        watches: manifest.watches || "",
        does: manifest.does || "",
        reports: manifest.reports || "",
        soul: NodeFs.existsSync(soulPath) ? NodeFs.readFileSync(soulPath, "utf8").slice(0, 4000) : "",
        memory: NodeFs.existsSync(memoryPath) ? NodeFs.readFileSync(memoryPath, "utf8").slice(0, 4000) : "",
      });
    } catch {
      continue;
    }
  }
  return results.sort((a, b) => a.name.localeCompare(b.name));
}

function pluginTemplateFiles(template: string, id: string, name: string) {
  const tpl = ORCA_PLUGIN_TEMPLATES.find((t) => t.id === template) ?? ORCA_PLUGIN_TEMPLATES[6]!;
  if (tpl.contentOnly) {
    return {
      manifest: {
        id,
        name,
        version: "1.0.0",
        description: tpl.description,
        type: tpl.id,
        category: tpl.category,
        permissions: [],
        ui: { sidebar: false },
      },
      code: null as string | null,
    };
  }
  return {
    manifest: {
      id,
      name,
      version: "1.0.0",
      description: tpl.description,
      type: tpl.id,
      category: tpl.category,
      entrypoint: "handler.mjs",
      refreshIntervalMs: 15000,
      permissions: tpl.id === "hook" ? ["events:subscribe"] : ["read:system"],
      ui: { sidebar: true },
    },
    code: `export async function run() {
  return {
    label: ${JSON.stringify(name)},
    value: "Active",
    detail: "Template: ${tpl.id} · Edit handler.mjs to customize",
    tone: "ok",
    actions: [{ id: "run", label: "Run" }],
  };
}

export async function onAction(actionId) {
  if (actionId === "run") {
    return {
      label: ${JSON.stringify(name)},
      value: "OK",
      detail: "Ran at " + new Date().toLocaleTimeString(),
      tone: "ok",
      actions: [{ id: "run", label: "Run" }],
    };
  }
  throw new Error("Unknown action: " + actionId);
}
`,
  };
}

async function buildState(forcePluginId?: string) {
  const stateFile = readStateFile();
  const discovered = discoverPlugins();
  const plugins = [];
  for (const plugin of discovered) {
    const rec = stateFile.plugins[plugin.manifest.id];
    const enabled = rec?.enabled ?? false;
    const isContentOnly = CONTENT_PLUGIN_TYPES.has(plugin.manifest.type || "") || !plugin.entrypointPath;
    const approved = isContentOnly || rec?.approvedFingerprint === plugin.fingerprint;
    const needsApproval = !isContentOnly && !approved;
    const shouldRun = enabled && approved && Boolean(plugin.entrypointPath);
    const snap = shouldRun
      ? await evaluatePlugin(plugin, forcePluginId === plugin.manifest.id)
      : null;
    plugins.push({
      id: plugin.manifest.id,
      name: plugin.manifest.name,
      version: plugin.manifest.version || "0.1.0",
      description: plugin.manifest.description || "",
      icon: plugin.manifest.icon || "puzzle",
      type: plugin.manifest.type || "widget",
      category: plugin.manifest.category || (plugin.manifest.categories?.[0] ?? "integrations"),
      permissions: plugin.manifest.permissions || [],
      contentOnly: isContentOnly,
      sidebar: plugin.manifest.ui?.sidebar ?? !isContentOnly,
      fingerprint: plugin.fingerprint,
      enabled,
      needsApproval,
      snapshot: snap?.data ?? null,
      error: snap?.error ?? null,
    });
  }
  return {
    pluginsDir: getPluginsDir(),
    botsDir: getBotsDir(),
    activeTheme: stateFile.activeTheme || "default",
    plugins,
    bots: discoverBots(),
    botTemplates: loadOrcaBotTemplates(),
    botMascots: PICKABLE_BOT_MASCOT_IDS,
    pluginCategories: ORCA_PLUGIN_CATEGORIES,
    pluginTemplates: ORCA_PLUGIN_TEMPLATES,
    themePresets: ORCA_THEME_PRESETS,
  };
}

function authorize(scope: typeof AuthOrchestrationReadScope | typeof AuthOrchestrationOperateScope) {
  return Effect.gen(function* () {
    const request = yield* HttpServerRequest.HttpServerRequest;
    const serverAuth = yield* EnvironmentAuth.EnvironmentAuth;
    const session = yield* serverAuth.authenticateHttpRequest(request);
    return session.scopes.includes(scope);
  }).pipe(Effect.catch(() => Effect.succeed(false)));
}

function jsonResponse(data: unknown, status = 200) {
  return HttpServerResponse.text(JSON.stringify(data), {
    status,
    contentType: "application/json",
    headers: { "Cache-Control": "no-store" },
  });
}

function getParamId(url: string, pattern: RegExp): string | null {
  const pathname = new URL(url, "http://localhost").pathname;
  const m = pattern.exec(pathname);
  const id = m?.[1] ?? null;
  return id && ID_RE.test(id) ? id : null;
}

function slugifyId(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
}

const layerStateRoute = HttpRouter.add(
  "GET",
  "/api/extensions/state",
  Effect.gen(function* () {
    if (!(yield* authorize(AuthOrchestrationReadScope))) return jsonResponse({ error: "unauthorized" }, 401);
    return jsonResponse(yield* Effect.promise(() => buildState()));
  }),
);

const layerThemeSetRoute = HttpRouter.add(
  "POST",
  "/api/extensions/theme",
  Effect.gen(function* () {
    if (!(yield* authorize(AuthOrchestrationOperateScope))) return jsonResponse({ error: "unauthorized" }, 401);
    const request = yield* HttpServerRequest.HttpServerRequest;
    const body = (yield* request.json.pipe(Effect.catch(() => Effect.succeed({})))) as { themeId?: string };
    const themeId = String(body.themeId || "default");
    if (!ORCA_THEME_PRESETS.some((t) => t.id === themeId)) return jsonResponse({ error: "unknown_theme" }, 400);
    const stateFile = readStateFile();
    stateFile.activeTheme = themeId;
    writeStateFile(stateFile);
    return jsonResponse(yield* Effect.promise(() => buildState()));
  }),
);

const layerPluginCreateRoute = HttpRouter.add(
  "POST",
  "/api/extensions/plugins",
  Effect.gen(function* () {
    if (!(yield* authorize(AuthOrchestrationOperateScope))) return jsonResponse({ error: "unauthorized" }, 401);
    const request = yield* HttpServerRequest.HttpServerRequest;
    const body = (yield* request.json.pipe(Effect.catch(() => Effect.succeed({})))) as {
      name?: string;
      template?: string;
    };
    const name = String(body.name || "").trim();
    const id = slugifyId(name);
    if (!id || !ID_RE.test(id)) return jsonResponse({ error: "invalid_plugin_id" }, 400);
    const pluginDir = NodePath.join(getPluginsDir(), id);
    if (NodeFs.existsSync(pluginDir)) return jsonResponse({ error: "already_exists" }, 409);
    const tpl = pluginTemplateFiles(String(body.template || "panel"), id, name);
    NodeFs.mkdirSync(pluginDir, { recursive: true });
    NodeFs.writeFileSync(NodePath.join(pluginDir, "plugin.json"), `${JSON.stringify(tpl.manifest, null, 2)}\n`);
    if (tpl.code) {
      NodeFs.writeFileSync(NodePath.join(pluginDir, "handler.mjs"), tpl.code);
    } else {
      // Content-only plugins auto-enable immediately (matches Orca).
      const stateFile = readStateFile();
      stateFile.plugins[id] = { enabled: true };
      writeStateFile(stateFile);
    }
    return jsonResponse(yield* Effect.promise(() => buildState()), 201);
  }),
);

const layerPluginEnableRoute = HttpRouter.add(
  "POST",
  "/api/extensions/plugins/:id/enable",
  Effect.gen(function* () {
    if (!(yield* authorize(AuthOrchestrationOperateScope))) return jsonResponse({ error: "unauthorized" }, 401);
    const request = yield* HttpServerRequest.HttpServerRequest;
    const id = getParamId(request.url, /^\/api\/extensions\/plugins\/([^/]+)\/enable$/);
    if (!id) return jsonResponse({ error: "invalid_id" }, 400);
    const plugin = discoverPlugins().find((p) => p.manifest.id === id);
    if (!plugin) return jsonResponse({ error: "not_found" }, 404);
    const stateFile = readStateFile();
    stateFile.plugins[id] = { enabled: true, approvedFingerprint: plugin.fingerprint };
    writeStateFile(stateFile);
    return jsonResponse(yield* Effect.promise(() => buildState(id)));
  }),
);

const layerPluginDisableRoute = HttpRouter.add(
  "POST",
  "/api/extensions/plugins/:id/disable",
  Effect.gen(function* () {
    if (!(yield* authorize(AuthOrchestrationOperateScope))) return jsonResponse({ error: "unauthorized" }, 401);
    const request = yield* HttpServerRequest.HttpServerRequest;
    const id = getParamId(request.url, /^\/api\/extensions\/plugins\/([^/]+)\/disable$/);
    if (!id) return jsonResponse({ error: "invalid_id" }, 400);
    const stateFile = readStateFile();
    stateFile.plugins[id] = { ...stateFile.plugins[id], enabled: false };
    writeStateFile(stateFile);
    return jsonResponse(yield* Effect.promise(() => buildState()));
  }),
);

const layerPluginRefreshRoute = HttpRouter.add(
  "POST",
  "/api/extensions/plugins/:id/refresh",
  Effect.gen(function* () {
    if (!(yield* authorize(AuthOrchestrationOperateScope))) return jsonResponse({ error: "unauthorized" }, 401);
    const request = yield* HttpServerRequest.HttpServerRequest;
    const id = getParamId(request.url, /^\/api\/extensions\/plugins\/([^/]+)\/refresh$/);
    if (!id) return jsonResponse({ error: "invalid_id" }, 400);
    return jsonResponse(yield* Effect.promise(() => buildState(id)));
  }),
);

const layerPluginActionRoute = HttpRouter.add(
  "POST",
  "/api/extensions/plugins/:id/action",
  Effect.gen(function* () {
    if (!(yield* authorize(AuthOrchestrationOperateScope))) return jsonResponse({ error: "unauthorized" }, 401);
    const request = yield* HttpServerRequest.HttpServerRequest;
    const id = getParamId(request.url, /^\/api\/extensions\/plugins\/([^/]+)\/action$/);
    if (!id) return jsonResponse({ error: "invalid_id" }, 400);
    const body = (yield* request.json.pipe(Effect.catch(() => Effect.succeed({})))) as { actionId?: string };
    if (!body.actionId || typeof body.actionId !== "string") return jsonResponse({ error: "missing_action" }, 400);
    const plugin = discoverPlugins().find((p) => p.manifest.id === id);
    const rec = readStateFile().plugins[id];
    if (!plugin || !plugin.entrypointPath || !rec?.enabled || rec.approvedFingerprint !== plugin.fingerprint) {
      return jsonResponse({ error: "plugin_not_active" }, 403);
    }
    yield* Effect.tryPromise({
      try: async () => {
        const mod = await loadPluginModule(plugin.entrypointPath!, plugin.fingerprint);
        if (typeof mod.onAction !== "function") throw new Error("Plugin does not export onAction()");
        const data = await mod.onAction(body.actionId!, { pluginDir: plugin.dir });
        snapshotCache.set(id, { fingerprint: plugin.fingerprint, at: Date.now(), data, error: null });
      },
      catch: (err) => (err instanceof Error ? err.message : String(err)),
    }).pipe(Effect.catch((msg) => Effect.succeed(msg)));
    return jsonResponse(yield* Effect.promise(() => buildState()));
  }),
);

const layerBotCreateRoute = HttpRouter.add(
  "POST",
  "/api/extensions/bots",
  Effect.gen(function* () {
    if (!(yield* authorize(AuthOrchestrationOperateScope))) return jsonResponse({ error: "unauthorized" }, 401);
    const request = yield* HttpServerRequest.HttpServerRequest;
    const body = (yield* request.json.pipe(Effect.catch(() => Effect.succeed({})))) as Partial<BotManifest> & {
      soul?: string;
      memory?: string;
    };
    const rawId = slugifyId(String(body.id || body.name || ""));
    if (!rawId || !ID_RE.test(rawId)) return jsonResponse({ error: "invalid_bot_id" }, 400);
    const botDir = NodePath.join(getBotsDir(), rawId);
    if (NodeFs.existsSync(botDir)) return jsonResponse({ error: "already_exists" }, 409);
    NodeFs.mkdirSync(NodePath.join(botDir, "skills"), { recursive: true });
    const manifest: BotManifest = {
      id: rawId,
      name: String(body.name || rawId),
      agent: String(body.agent || "antigravity"),
      avatar: String(body.avatar || "mascot:A1"),
      enabled: true,
      schedule: String(body.schedule || ""),
      plugins: Array.isArray(body.plugins) ? body.plugins : [],
      connectors: Array.isArray(body.connectors) ? body.connectors : [],
      skills: Array.isArray(body.skills) ? body.skills : [],
      category: String(body.category || "personal"),
      description: String(body.description || ""),
      watches: String(body.watches || ""),
      does: String(body.does || ""),
      reports: String(body.reports || ""),
    };
    NodeFs.writeFileSync(NodePath.join(botDir, "bot.json"), `${JSON.stringify(manifest, null, 2)}\n`);
    NodeFs.writeFileSync(
      NodePath.join(botDir, "SOUL.md"),
      body.soul?.trim() ? `${body.soul.trim()}\n` : `# ${manifest.name}\n\n${manifest.does || manifest.description}\n`,
    );
    NodeFs.writeFileSync(
      NodePath.join(botDir, "MEMORY.md"),
      body.memory?.trim() ? `${body.memory.trim()}\n` : "# Memory\n\n",
    );
    return jsonResponse(yield* Effect.promise(() => buildState()), 201);
  }),
);

const layerBotUpdateRoute = HttpRouter.add(
  "POST",
  "/api/extensions/bots/:id/update",
  Effect.gen(function* () {
    if (!(yield* authorize(AuthOrchestrationOperateScope))) return jsonResponse({ error: "unauthorized" }, 401);
    const request = yield* HttpServerRequest.HttpServerRequest;
    const id = getParamId(request.url, /^\/api\/extensions\/bots\/([^/]+)\/update$/);
    if (!id) return jsonResponse({ error: "invalid_id" }, 400);
    const botDir = NodePath.join(getBotsDir(), id);
    const botJsonPath = NodePath.join(botDir, "bot.json");
    if (!NodeFs.existsSync(botJsonPath)) return jsonResponse({ error: "not_found" }, 404);
    const body = (yield* request.json.pipe(Effect.catch(() => Effect.succeed({})))) as Partial<BotManifest> & {
      soul?: string;
      memory?: string;
    };
    const existing = JSON.parse(NodeFs.readFileSync(botJsonPath, "utf8")) as BotManifest;
    const updated: BotManifest = {
      ...existing,
      name: body.name !== undefined ? String(body.name) : existing.name,
      agent: body.agent !== undefined ? String(body.agent) : existing.agent,
      avatar: body.avatar !== undefined ? String(body.avatar) : existing.avatar,
      schedule: body.schedule !== undefined ? String(body.schedule) : existing.schedule,
      plugins: Array.isArray(body.plugins) ? body.plugins : existing.plugins,
      connectors: Array.isArray(body.connectors) ? body.connectors : existing.connectors,
      skills: Array.isArray(body.skills) ? body.skills : existing.skills,
      category: body.category !== undefined ? String(body.category) : existing.category,
      description: body.description !== undefined ? String(body.description) : existing.description,
      watches: body.watches !== undefined ? String(body.watches) : existing.watches,
      does: body.does !== undefined ? String(body.does) : existing.does,
      reports: body.reports !== undefined ? String(body.reports) : existing.reports,
    };
    NodeFs.writeFileSync(botJsonPath, `${JSON.stringify(updated, null, 2)}\n`);
    if (body.soul !== undefined) NodeFs.writeFileSync(NodePath.join(botDir, "SOUL.md"), `${String(body.soul).trim()}\n`);
    if (body.memory !== undefined) NodeFs.writeFileSync(NodePath.join(botDir, "MEMORY.md"), `${String(body.memory).trim()}\n`);
    return jsonResponse(yield* Effect.promise(() => buildState()));
  }),
);

const layerBotDeleteRoute = HttpRouter.add(
  "POST",
  "/api/extensions/bots/:id/delete",
  Effect.gen(function* () {
    if (!(yield* authorize(AuthOrchestrationOperateScope))) return jsonResponse({ error: "unauthorized" }, 401);
    const request = yield* HttpServerRequest.HttpServerRequest;
    const id = getParamId(request.url, /^\/api\/extensions\/bots\/([^/]+)\/delete$/);
    if (!id) return jsonResponse({ error: "invalid_id" }, 400);
    const botDir = NodePath.join(getBotsDir(), id);
    if (!NodeFs.existsSync(botDir)) return jsonResponse({ error: "not_found" }, 404);
    NodeFs.rmSync(botDir, { recursive: true, force: true });
    return jsonResponse(yield* Effect.promise(() => buildState()));
  }),
);

const layerBotToggleRoute = HttpRouter.add(
  "POST",
  "/api/extensions/bots/:id/toggle",
  Effect.gen(function* () {
    if (!(yield* authorize(AuthOrchestrationOperateScope))) return jsonResponse({ error: "unauthorized" }, 401);
    const request = yield* HttpServerRequest.HttpServerRequest;
    const id = getParamId(request.url, /^\/api\/extensions\/bots\/([^/]+)\/toggle$/);
    if (!id) return jsonResponse({ error: "invalid_id" }, 400);
    const botJsonPath = NodePath.join(getBotsDir(), id, "bot.json");
    if (!NodeFs.existsSync(botJsonPath)) return jsonResponse({ error: "not_found" }, 404);
    const manifest = JSON.parse(NodeFs.readFileSync(botJsonPath, "utf8")) as BotManifest;
    manifest.enabled = !(manifest.enabled ?? true);
    NodeFs.writeFileSync(botJsonPath, `${JSON.stringify(manifest, null, 2)}\n`);
    return jsonResponse(yield* Effect.promise(() => buildState()));
  }),
);

export const layer = Layer.mergeAll(
  layerStateRoute,
  layerThemeSetRoute,
  layerPluginCreateRoute,
  layerPluginEnableRoute,
  layerPluginDisableRoute,
  layerPluginRefreshRoute,
  layerPluginActionRoute,
  layerBotCreateRoute,
  layerBotUpdateRoute,
  layerBotDeleteRoute,
  layerBotToggleRoute,
);
