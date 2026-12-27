import {
  ArrowLeft,
  BatteryCharging,
  Bot,
  Check,
  ChevronDown,
  ChevronRight,
  Code,
  FilePen,
  Gamepad2,
  GripHorizontal,
  Languages,
  Palette,
  PanelRight,
  Pencil,
  Plug,
  Plus,
  Puzzle,
  RefreshCw,
  Server,
  Shapes,
  ShieldAlert,
  Shuffle,
  SlidersHorizontal,
  Terminal,
  Trash2,
  X,
} from "lucide-react";
import { memo, useCallback, useEffect, useRef, useState, type ComponentType } from "react";

import { useNavigate } from "@tanstack/react-router";
import { resolvePrimaryEnvironmentHttpUrl } from "../../environments/primary";
import { SidebarInset } from "../ui/sidebar";
import { useNavigateToMainApp } from "./mainAppLocation";

interface PluginAction {
  id: string;
  label: string;
}

interface PluginWidgetSnapshot {
  label: string;
  value: string;
  detail?: string;
  tone?: "ok" | "warning" | "danger" | "neutral";
  actions?: PluginAction[];
}

interface ExtensionPlugin {
  id: string;
  name: string;
  version: string;
  description: string;
  icon: string;
  type: string;
  category: string;
  permissions: string[];
  contentOnly: boolean;
  sidebar: boolean;
  fingerprint: string;
  enabled: boolean;
  needsApproval: boolean;
  snapshot: PluginWidgetSnapshot | null;
  error: string | null;
}

interface ExtensionBot {
  id: string;
  name: string;
  agent: string;
  avatar: string;
  enabled: boolean;
  status?: "idle" | "working" | "responded";
  schedule: string;
  plugins: string[];
  connectors: string[];
  skills: string[];
  category: string;
  description: string;
  watches: string;
  does: string;
  reports: string;
  soul: string;
  memory: string;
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

interface PluginCategory {
  id: string;
  label: string;
}

interface PluginTemplate {
  id: string;
  name: string;
  category: string;
  contentOnly: boolean;
  description: string;
}

interface ThemePreset {
  id: string;
  name: string;
  bg: string;
  fg: string;
  accent: string;
  mode: string;
}

interface ExtensionsState {
  pluginsDir: string;
  botsDir: string;
  activeTheme: string;
  plugins: ExtensionPlugin[];
  bots: ExtensionBot[];
  botTemplates: OrcaBotTemplate[];
  botMascots: string[];
  pluginCategories: PluginCategory[];
  pluginTemplates: PluginTemplate[];
  themePresets: ThemePreset[];
}

const CATEGORY_ICONS: Record<string, ComponentType<{ className?: string }>> = {
  all: Puzzle,
  themes: Palette,
  languages: Code,
  translations: Languages,
  icons: Shapes,
  editors: FilePen,
  commands: PanelRight,
  machines: Server,
  agents: Bot,
  integrations: Plug,
  games: Gamepad2,
};

const BOT_CATEGORIES = [
  { id: "all", label: "All" },
  { id: "coding", label: "Coding" },
  { id: "ops", label: "Ops" },
  { id: "personal", label: "Personal" },
  { id: "planning", label: "Planning" },
  { id: "releases", label: "Releases" },
  { id: "support", label: "Support" },
];

function extractMascotId(avatar?: string): string {
  if (!avatar) return "A1";
  if (avatar.startsWith("mascot:")) return avatar.slice(7) || "A1";
  if (/^[A-Z][0-9]$/.test(avatar)) return avatar;
  return "A1";
}

function MascotAvatar({ avatar, size = "sm", alt = "Bot" }: { avatar?: string; size?: "xs" | "sm" | "md" | "lg"; alt?: string }) {
  const id = extractMascotId(avatar);
  const cls =
    size === "lg"
      ? "size-11 rounded-xl"
      : size === "md"
        ? "size-8 rounded-lg"
        : size === "xs"
          ? "size-4 rounded"
          : "size-6 rounded-md";
  return (
    <img
      src={`/bot-mascots/${id}.webp`}
      alt={alt}
      className={`${cls} shrink-0 border border-border/60 bg-muted/40 object-cover`}
      loading="lazy"
    />
  );
}

function toneClass(tone?: PluginWidgetSnapshot["tone"]) {
  if (tone === "danger") return "text-red-500";
  if (tone === "warning") return "text-amber-500";
  if (tone === "ok") return "text-emerald-500";
  return "text-foreground";
}

function applyThemeVars(preset: ThemePreset | undefined) {
  if (!preset) return;
  const root = document.documentElement;
  if (preset.id === "default") {
    root.style.removeProperty("--background");
    root.style.removeProperty("--foreground");
    root.style.removeProperty("--primary");
    root.style.removeProperty("--sidebar");
    return;
  }
  root.style.setProperty("--background", preset.bg);
  root.style.setProperty("--foreground", preset.fg);
  root.style.setProperty("--primary", preset.accent);
  root.style.setProperty("--sidebar", preset.bg);
}

function apiUrl(path: string): string {
  return resolvePrimaryEnvironmentHttpUrl(path);
}

function useExtensionsState() {
  const [state, setState] = useState<ExtensionsState | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const fetchState = useCallback(async () => {
    try {
      const res = await fetch(apiUrl("/api/extensions/state"), { credentials: "include" });
      if (!res.ok) return;
      const data = (await res.json()) as ExtensionsState;
      setState(data);
      applyThemeVars(data.themePresets.find((t) => t.id === data.activeTheme));
    } catch {
      // Ignore transient errors while disconnected.
    }
  }, []);

  useEffect(() => {
    void fetchState();
    const timer = window.setInterval(() => {
      void fetchState();
    }, 10000);
    const onUpdated = () => void fetchState();
    window.addEventListener("t3:extensions-updated", onUpdated);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("t3:extensions-updated", onUpdated);
    };
  }, [fetchState]);

  const mutate = useCallback(async (url: string, key: string, body?: unknown) => {
    setBusyId(key);
    try {
      const res = await fetch(apiUrl(url), {
        method: "POST",
        credentials: "include",
        headers: body ? { "Content-Type": "application/json" } : undefined,
        body: body ? JSON.stringify(body) : undefined,
      });
      if (res.ok) {
        const data = (await res.json()) as ExtensionsState;
        setState(data);
        applyThemeVars(data.themePresets.find((t) => t.id === data.activeTheme));
        window.dispatchEvent(new Event("t3:extensions-updated"));
      }
    } finally {
      setBusyId(null);
    }
  }, []);

  return { state, busyId, fetchState, mutate };
}

/**
 * Floating overlay widgets (like Orca's Pet / Battery Watcher plugin)
 * sitting cleanly on top of the screen, draggable with saved position.
 */
export const FloatingPluginWidgets = memo(function FloatingPluginWidgets() {
  const { state, busyId, mutate } = useExtensionsState();
  const [pos, setPos] = useState<{ x: number; y: number }>(() => {
    try {
      const saved = window.localStorage.getItem("t3:floating-plugin-pos");
      if (saved) return JSON.parse(saved) as { x: number; y: number };
    } catch {
      // Ignore storage failures.
    }
    return { x: Math.max(20, (typeof window !== "undefined" ? window.innerWidth : 1200) - 240), y: 16 };
  });
  const dragRef = useRef<{ dx: number; dy: number } | null>(null);

  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      if (!dragRef.current) return;
      setPos({
        x: Math.max(8, Math.min(window.innerWidth - 180, e.clientX - dragRef.current.dx)),
        y: Math.max(8, Math.min(window.innerHeight - 60, e.clientY - dragRef.current.dy)),
      });
    };
    const onUp = () => {
      if (!dragRef.current) return;
      dragRef.current = null;
      setPos((cur) => {
        try {
          window.localStorage.setItem("t3:floating-plugin-pos", JSON.stringify(cur));
        } catch {
          // Ignore storage failures.
        }
        return cur;
      });
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    };
  }, []);

  const overlayPlugins = (state?.plugins ?? []).filter(
    (p) => p.enabled && !p.needsApproval && p.snapshot,
  );
  if (overlayPlugins.length === 0) return null;

  return (
    <div
      className="fixed z-40 flex flex-col gap-1.5 select-none"
      style={{ left: `${pos.x}px`, top: `${pos.y}px` }}
    >
      {overlayPlugins.map((plugin) => (
        <div
          key={plugin.id}
          className="flex min-w-[205px] items-center gap-2 rounded-xl border border-border/80 bg-background/90 px-2.5 py-2 text-xs shadow-lg backdrop-blur-md"
        >
          <span
            onPointerDown={(e) => {
              dragRef.current = { dx: e.clientX - pos.x, dy: e.clientY - pos.y };
            }}
            className="cursor-grab text-muted-foreground/60 hover:text-muted-foreground active:cursor-grabbing"
            title="Drag to move"
          >
            <GripHorizontal className="size-3.5" />
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex items-center justify-between gap-2">
              <span className="flex items-center gap-1 truncate font-medium text-foreground">
                {plugin.icon === "battery" ? (
                  <BatteryCharging className="size-3.5 shrink-0 text-emerald-500" />
                ) : (
                  <Terminal className="size-3.5 shrink-0" />
                )}
                {plugin.snapshot!.label}
              </span>
              <span className={`font-semibold tabular-nums ${toneClass(plugin.snapshot!.tone)}`}>
                {plugin.snapshot!.value}
              </span>
            </div>
            {plugin.snapshot!.detail ? (
              <div className="truncate text-[10px] text-muted-foreground">
                {plugin.snapshot!.detail}
              </div>
            ) : null}
            {plugin.snapshot!.actions && plugin.snapshot!.actions.length > 0 ? (
              <div className="mt-1 flex flex-wrap gap-1">
                {plugin.snapshot!.actions.map((action) => (
                  <button
                    key={action.id}
                    type="button"
                    disabled={busyId === `${plugin.id}:${action.id}`}
                    onClick={() =>
                      void mutate(`/api/extensions/plugins/${plugin.id}/action`, `${plugin.id}:${action.id}`, {
                        actionId: action.id,
                      })
                    }
                    className="rounded border border-border bg-muted/60 px-1.5 py-0.5 text-[10px] font-medium text-foreground hover:bg-accent disabled:opacity-50"
                  >
                    {action.label}
                  </button>
                ))}
              </div>
            ) : null}
          </div>
        </div>
      ))}
    </div>
  );
});

/**
 * TOP of sidebar: AI Bots ONLY.
 * Clicking New or a bot opens a clean centered DIALOG BOX (not full-screen!).
 */
export const SidebarBots = memo(function SidebarBots() {
  const { state, busyId, fetchState, mutate } = useExtensionsState();
  const [open, setOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [botCat, setBotCat] = useState("all");
  const [showBotForm, setShowBotForm] = useState(false);
  const [editingBotId, setEditingBotId] = useState<string | null>(null);
  const [botName, setBotName] = useState("");
  const [botAvatar, setBotAvatar] = useState("mascot:B1");
  const [botCategory, setBotCategory] = useState("coding");
  const [botAgent, setBotAgent] = useState("antigravity");
  const [botSchedule, setBotSchedule] = useState("");
  const [botDesc, setBotDesc] = useState("");
  const [botWatches, setBotWatches] = useState("");
  const [botDoes, setBotDoes] = useState("");
  const [botReports, setBotReports] = useState("");
  const [botConnectors, setBotConnectors] = useState<string[]>([]);
  const [botSkills, setBotSkills] = useState<string[]>([]);
  const [botSoul, setBotSoul] = useState("");
  const [botMemory, setBotMemory] = useState("");
  const [selectedTemplate, setSelectedTemplate] = useState<OrcaBotTemplate | null>(null);

  const resetBotForm = () => {
    setEditingBotId(null);
    setSelectedTemplate(null);
    setBotName("");
    setBotAvatar("mascot:B1");
    setBotCategory("coding");
    setBotAgent("antigravity");
    setBotSchedule("");
    setBotDesc("");
    setBotWatches("");
    setBotDoes("");
    setBotReports("");
    setBotConnectors([]);
    setBotSkills([]);
    setBotSoul("");
    setBotMemory("");
    setShowBotForm(false);
  };

  const applyOrcaTemplate = (tpl: OrcaBotTemplate) => {
    setSelectedTemplate(tpl);
    setEditingBotId(null);
    setBotName(tpl.name);
    setBotAvatar(`mascot:${tpl.mascot}`);
    setBotCategory(tpl.category);
    setBotAgent("antigravity");
    setBotSchedule(tpl.schedules[0]?.rrule ?? "");
    setBotDesc(tpl.line);
    setBotWatches(tpl.watches);
    setBotDoes(tpl.does);
    setBotReports(tpl.reports);
    setBotConnectors(tpl.connectors);
    setBotSkills(tpl.skills);
    setBotSoul(
      `# ${tpl.name}\n\n${tpl.firstChat}\n\n## Watches\n${tpl.watches}\n\n## Does\n${tpl.does}\n\n## Reports\n${tpl.reports}\n` +
        (tpl.skills.length ? `\n## Skills\n${tpl.skills.map((s) => `- ${s}`).join("\n")}\n` : ""),
    );
    setBotMemory("# Memory\n\n");
    setShowBotForm(true);
  };

  const openEditBot = (bot: ExtensionBot) => {
    setSelectedTemplate(null);
    setEditingBotId(bot.id);
    setBotName(bot.name);
    setBotAvatar(bot.avatar);
    setBotCategory(bot.category || "coding");
    setBotAgent(bot.agent);
    setBotSchedule(bot.schedule);
    setBotDesc(bot.description);
    setBotWatches(bot.watches || "");
    setBotDoes(bot.does || "");
    setBotReports(bot.reports || "");
    setBotConnectors(bot.connectors || []);
    setBotSkills(bot.skills || []);
    setBotSoul(bot.soul);
    setBotMemory(bot.memory);
    setShowBotForm(true);
    setOpen(true);
  };

  const shuffleMascot = () => {
    const pool = (state?.botMascots ?? ["A1", "B1", "J1"]).filter((id) => `mascot:${id}` !== botAvatar);
    const pick = pool[Math.floor(Math.random() * pool.length)] ?? "A1";
    setBotAvatar(`mascot:${pick}`);
  };

  const saveBot = async () => {
    if (!botName.trim()) return;
    const payload = {
      name: botName.trim(),
      avatar: botAvatar,
      category: botCategory,
      agent: botAgent,
      schedule: botSchedule.trim(),
      description: botDesc.trim(),
      watches: botWatches.trim(),
      does: botDoes.trim(),
      reports: botReports.trim(),
      connectors: botConnectors,
      skills: botSkills,
      plugins: [],
      soul: botSoul,
      memory: botMemory,
    };
    if (editingBotId) {
      await mutate(`/api/extensions/bots/${editingBotId}/update`, `bot-save-${editingBotId}`, payload);
    } else {
      await mutate("/api/extensions/bots", "bot-save-new", payload);
    }
    resetBotForm();
  };

  const bots = state?.bots ?? [];
  const filteredTemplates = (state?.botTemplates ?? []).filter(
    (t) => botCat === "all" || t.category === botCat,
  );

  return (
    <div className="border-b border-sidebar-border/60 px-2.5 pb-2 pt-1.5">
      <div className="mb-1.5 flex items-center justify-between px-0.5">
        <button
          type="button"
          onClick={() => setCollapsed((c) => !c)}
          className="flex items-center gap-1.5 text-xs font-medium text-foreground/90 hover:text-foreground"
        >
          <span>Bots</span>
          {bots.length > 0 ? (
            <span className="rounded-md bg-sidebar-accent px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground">
              {bots.length}
            </span>
          ) : null}
        </button>
        <div className="flex items-center gap-0.5">
          <button
            type="button"
            onClick={() => setCollapsed((c) => !c)}
            className="cursor-pointer rounded p-1 text-muted-foreground hover:bg-sidebar-accent hover:text-foreground"
            title={collapsed ? "Expand" : "Collapse"}
          >
            {collapsed ? <ChevronRight className="size-3.5" /> : <ChevronDown className="size-3.5" />}
          </button>
          <button
            type="button"
            onClick={() => {
              setOpen(true);
              void fetchState();
            }}
            className="cursor-pointer rounded p-1 text-muted-foreground hover:bg-sidebar-accent hover:text-foreground"
            title="Manage Bots"
          >
            <SlidersHorizontal className="size-3.5" />
          </button>
          <button
            type="button"
            onClick={() => {
              resetBotForm();
              setShowBotForm(false);
              setOpen(true);
              void fetchState();
            }}
            className="cursor-pointer rounded p-1 text-muted-foreground hover:bg-sidebar-accent hover:text-foreground"
            title="New Bot"
          >
            <Plus className="size-3.5" />
          </button>
        </div>
      </div>

      {!collapsed ? (
        <div className="flex flex-nowrap gap-2 overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {bots.map((bot) => {
            const dotClass =
              bot.status === "working"
                ? "bg-amber-400 animate-pulse"
                : bot.status === "responded"
                  ? "bg-emerald-500"
                  : bot.enabled
                    ? "bg-emerald-500/80"
                    : "bg-muted-foreground/30";
            const statusTitle =
              bot.status === "working"
                ? "Working"
                : bot.status === "responded"
                  ? "Responded"
                  : bot.enabled
                    ? "Active"
                    : "Paused";
            return (
              <button
                key={bot.id}
                type="button"
                onClick={() => openEditBot(bot)}
                className="group flex w-[62px] shrink-0 cursor-pointer flex-col items-center gap-1 text-center"
                title={`${bot.name} (${statusTitle})`}
              >
                <div className="relative flex h-12 w-full items-center justify-center rounded-xl border border-sidebar-border/60 bg-sidebar-accent/40 transition-colors group-hover:border-primary/40 group-hover:bg-sidebar-accent/80">
                  <MascotAvatar avatar={bot.avatar} size="md" alt={bot.name} />
                  <span
                    className={`absolute right-1.5 top-1.5 size-2 rounded-full ring-2 ring-sidebar ${dotClass}`}
                    title={statusTitle}
                  />
                </div>
                <span className="w-full truncate text-[10px] font-medium text-muted-foreground group-hover:text-foreground">
                  {bot.name}
                </span>
              </button>
            );
          })}
          {bots.length === 0 ? (
            <button
              type="button"
              onClick={() => {
                setOpen(true);
                void fetchState();
              }}
              className="group flex w-[62px] shrink-0 flex-col items-center gap-1 text-center"
            >
              <div className="flex h-12 w-full items-center justify-center rounded-xl border border-dashed border-sidebar-border bg-sidebar-accent/20 text-muted-foreground transition-colors group-hover:border-primary/50 group-hover:text-foreground">
                <Plus className="size-4" />
              </div>
              <span className="w-full truncate text-[10px] text-muted-foreground group-hover:text-foreground">
                New Bot
              </span>
            </button>
          ) : null}
        </div>
      ) : null}

      {/* Centered Dialog Box for AI Bots */}
      {open ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs"
          onClick={() => setOpen(false)}
        >
          <div
            className="flex max-h-[85vh] w-full max-w-3xl flex-col overflow-hidden rounded-xl border border-border bg-background shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-border px-4 py-3">
              <div className="flex items-center gap-2">
                <Bot className="size-4 text-primary" />
                <span className="text-sm font-semibold">AI Bots</span>
                <span className="rounded bg-muted px-1.5 py-0.5 text-[10px] text-muted-foreground">
                  {bots.length} active
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    resetBotForm();
                    setShowBotForm(true);
                  }}
                  className="flex items-center gap-1 rounded-md border border-border px-2 py-1 text-[11px] font-medium hover:bg-accent"
                >
                  <Plus className="size-3" />
                  Blank Bot
                </button>
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  className="rounded-md p-1 text-muted-foreground hover:bg-accent hover:text-foreground"
                  aria-label="Close"
                >
                  <X className="size-4" />
                </button>
              </div>
            </div>

            <div className="overflow-y-auto p-4">
              {showBotForm ? (
                <div className="mb-4 rounded-xl border border-primary/40 bg-accent/15 p-3.5">
                  <div className="mb-3 flex items-center justify-between">
                    <div className="flex items-center gap-2.5">
                      <MascotAvatar avatar={botAvatar} size="lg" alt={botName || "Bot"} />
                      <div>
                        <div className="text-sm font-semibold text-foreground">
                          {editingBotId ? `Edit ${botName}` : selectedTemplate ? selectedTemplate.name : "New AI Bot"}
                        </div>
                        <button
                          type="button"
                          onClick={shuffleMascot}
                          className="mt-0.5 flex items-center gap-1 text-[11px] text-muted-foreground hover:text-foreground"
                        >
                          <Shuffle className="size-3" />
                          Shuffle mascot ({extractMascotId(botAvatar)})
                        </button>
                      </div>
                    </div>
                    <button type="button" onClick={resetBotForm} className="text-xs text-muted-foreground hover:text-foreground">
                      Cancel
                    </button>
                  </div>

                  <div className="mb-3 flex flex-wrap gap-1.5">
                    {(state?.botMascots ?? []).map((id) => {
                      const selected = extractMascotId(botAvatar) === id;
                      return (
                        <button
                          key={id}
                          type="button"
                          onClick={() => setBotAvatar(`mascot:${id}`)}
                          className={`rounded-lg p-0.5 transition-all ${
                            selected ? "ring-2 ring-primary ring-offset-1 ring-offset-background" : "opacity-75 hover:opacity-100"
                          }`}
                          title={`mascot:${id}`}
                        >
                          <img src={`/bot-mascots/${id}.webp`} alt={id} className="size-8 rounded-md object-cover" />
                        </button>
                      );
                    })}
                  </div>

                  <div className="flex flex-col gap-2">
                    <div className="flex flex-wrap gap-2">
                      <input
                        value={botName}
                        onChange={(e) => setBotName(e.target.value)}
                        placeholder="Bot name"
                        className="min-w-[160px] flex-1 rounded-md border border-border bg-background px-2.5 py-1.5 text-xs outline-none focus:border-primary"
                      />
                      <select
                        value={botAgent}
                        onChange={(e) => setBotAgent(e.target.value)}
                        className="rounded-md border border-border bg-background px-2.5 py-1.5 text-xs outline-none focus:border-primary"
                      >
                        <option value="antigravity">Antigravity</option>
                        <option value="claude">Claude Code</option>
                        <option value="codex">Codex</option>
                        <option value="opencode">OpenCode</option>
                      </select>
                      <input
                        value={botSchedule}
                        onChange={(e) => setBotSchedule(e.target.value)}
                        placeholder="cron (e.g. 0 9 * * 1)"
                        className="w-36 rounded-md border border-border bg-background px-2.5 py-1.5 font-mono text-xs outline-none focus:border-primary"
                      />
                    </div>
                    <input
                      value={botDesc}
                      onChange={(e) => setBotDesc(e.target.value)}
                      placeholder="One-line summary"
                      className="rounded-md border border-border bg-background px-2.5 py-1.5 text-xs outline-none focus:border-primary"
                    />
                    {selectedTemplate ? (
                      <div className="grid grid-cols-1 gap-2 rounded-lg border border-border/70 bg-background/60 p-2.5 text-[11px] sm:grid-cols-3">
                        <div>
                          <div className="font-semibold text-foreground">Watches</div>
                          <div className="text-muted-foreground">{selectedTemplate.watches}</div>
                        </div>
                        <div>
                          <div className="font-semibold text-foreground">Does</div>
                          <div className="text-muted-foreground">{selectedTemplate.does}</div>
                        </div>
                        <div>
                          <div className="font-semibold text-foreground">Reports</div>
                          <div className="text-muted-foreground">{selectedTemplate.reports}</div>
                        </div>
                      </div>
                    ) : null}
                    <textarea
                      value={botSoul}
                      onChange={(e) => setBotSoul(e.target.value)}
                      rows={4}
                      placeholder="SOUL.md instructions..."
                      className="rounded-md border border-border bg-background px-2.5 py-1.5 font-mono text-[11px] outline-none focus:border-primary"
                    />
                    <textarea
                      value={botMemory}
                      onChange={(e) => setBotMemory(e.target.value)}
                      rows={2}
                      placeholder="MEMORY.md notes..."
                      className="rounded-md border border-border bg-background px-2.5 py-1.5 font-mono text-[11px] outline-none focus:border-primary"
                    />
                    <button
                      type="button"
                      disabled={!botName.trim() || busyId?.startsWith("bot-save")}
                      onClick={() => void saveBot()}
                      className="w-fit rounded-md bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground hover:opacity-90 disabled:opacity-50"
                    >
                      {editingBotId ? "Save Changes" : "Create Bot"}
                    </button>
                  </div>
                </div>
              ) : null}

              {bots.length > 0 ? (
                <div className="mb-4">
                  <div className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                    Your Bots
                  </div>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    {bots.map((bot) => (
                      <div key={bot.id} className="rounded-lg border border-border p-3 text-xs">
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-start gap-2.5">
                            <MascotAvatar avatar={bot.avatar} size="md" alt={bot.name} />
                            <div>
                              <div className="font-semibold text-foreground">{bot.name}</div>
                              <div className="text-[10px] text-muted-foreground">{bot.agent}</div>
                            </div>
                          </div>
                          <div className="flex items-center gap-1">
                            <button type="button" onClick={() => openEditBot(bot)} className="rounded border border-border p-1 hover:bg-accent">
                              <Pencil className="size-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => void mutate(`/api/extensions/bots/${bot.id}/toggle`, bot.id)}
                              className={`rounded border px-2 py-0.5 text-[11px] ${bot.enabled ? "border-emerald-500/40 text-emerald-500" : "border-border text-muted-foreground"}`}
                            >
                              {bot.enabled ? "On" : "Off"}
                            </button>
                            <button type="button" onClick={() => void mutate(`/api/extensions/bots/${bot.id}/delete`, `del-${bot.id}`)} className="rounded border border-border p-1 hover:text-red-500">
                              <Trash2 className="size-3.5" />
                            </button>
                          </div>
                        </div>
                        {bot.description ? <p className="mt-1.5 text-[11px] text-muted-foreground">{bot.description}</p> : null}
                      </div>
                    ))}
                  </div>
                </div>
              ) : null}

              <div className="mb-2 flex flex-wrap gap-1">
                {BOT_CATEGORIES.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => setBotCat(c.id)}
                    className={`rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${
                      botCat === c.id ? "border-primary bg-primary/15 text-foreground" : "border-border text-muted-foreground hover:bg-accent"
                    }`}
                  >
                    {c.label}
                  </button>
                ))}
              </div>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {filteredTemplates.map((tpl) => (
                  <button
                    key={tpl.id}
                    type="button"
                    onClick={() => applyOrcaTemplate(tpl)}
                    className="flex flex-col gap-1.5 rounded-lg border border-border p-3 text-left transition-colors hover:border-primary/50 hover:bg-accent/40"
                  >
                    <div className="flex items-center gap-2.5">
                      <MascotAvatar avatar={`mascot:${tpl.mascot}`} size="md" alt={tpl.name} />
                      <div className="min-w-0">
                        <div className="truncate text-xs font-semibold text-foreground">{tpl.name}</div>
                        <div className="text-[10px] capitalize text-muted-foreground">{tpl.category}</div>
                      </div>
                    </div>
                    <p className="line-clamp-2 text-[11px] text-muted-foreground">{tpl.line}</p>
                    {(tpl.connectors.length > 0 || tpl.skills.length > 0) ? (
                      <div className="flex flex-wrap gap-1">
                        {tpl.connectors.map((c) => (
                          <span key={c} className="rounded bg-muted px-1.5 py-0.5 text-[10px] text-muted-foreground">{c}</span>
                        ))}
                        {tpl.skills.map((s) => (
                          <span key={s} className="rounded border border-border px-1.5 py-0.5 font-mono text-[9px] text-muted-foreground">{s}</span>
                        ))}
                      </div>
                    ) : null}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
});

/**
 * REAL native T3 Code utility page (`/_chat/plugins`) rendered inside `<SidebarInset>`
 * beside the sidebar — NOT a dialog box! Triggered from the bottom sidebar utility icon.
 */
export const PluginsPage = memo(function PluginsPage() {
  const { state, busyId, fetchState, mutate } = useExtensionsState();
  const [section, setSection] = useState<"plugins" | "templates" | "themes">("plugins");
  const [pluginCat, setPluginCat] = useState("all");
  const [pluginSearch, setPluginSearch] = useState("");
  const [newPluginName, setNewPluginName] = useState("");
  const navigate = useNavigate();
  const navigateToMainApp = useNavigateToMainApp();
  const handleBack = () => {
    if (window.history.length > 1) {
      window.history.back();
      window.setTimeout(() => {
        if (window.location.pathname.startsWith("/plugins")) {
          void navigate({ to: "/" });
        }
      }, 150);
    } else {
      void navigateToMainApp();
      void navigate({ to: "/" });
    }
  };

  const filteredPlugins = (state?.plugins ?? []).filter((p) => {
    const catOk = pluginCat === "all" || p.category === pluginCat;
    const q = pluginSearch.trim().toLowerCase();
    const searchOk = !q || p.name.toLowerCase().includes(q) || p.description.toLowerCase().includes(q);
    return catOk && searchOk;
  });

  const createPluginFromTemplate = async (templateId: string) => {
    const name = newPluginName.trim() || `${templateId}-plugin`;
    await mutate("/api/extensions/plugins", `tpl-${templateId}`, { name, template: templateId });
    setNewPluginName("");
    setSection("plugins");
  };

  return (
    <SidebarInset className="flex h-dvh flex-col overflow-hidden bg-background">
      <div className="flex h-12 shrink-0 items-center justify-between gap-3 border-b border-border/60 px-4">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={handleBack}
            className="flex cursor-pointer items-center gap-1.5 rounded-md border border-border px-2.5 py-1 text-xs font-medium text-muted-foreground hover:bg-accent hover:text-foreground"
          >
            <ArrowLeft className="size-3.5" />
            Back
          </button>
          <div className="flex items-center gap-2">
            <Puzzle className="size-4 text-primary" />
            <span className="text-sm font-semibold">Plugins &amp; Themes</span>
          </div>
        </div>
        <button
          type="button"
          onClick={() => void fetchState()}
          className="flex items-center gap-1.5 rounded-md border border-border px-2.5 py-1 text-xs text-muted-foreground hover:bg-accent hover:text-foreground"
        >
          <RefreshCw className="size-3.5" />
          Refresh
        </button>
      </div>

      <div className="flex min-h-0 flex-1 overflow-hidden">
        {/* Second sidebar next to the main sidebar */}
        <nav className="w-52 shrink-0 overflow-y-auto border-r border-border/60 p-2.5">
          <div className="flex flex-col gap-0.5">
            {([
              { id: "plugins", label: `Installed (${state?.plugins.length ?? 0})`, icon: Puzzle },
              { id: "templates", label: "Templates (10)", icon: Plus },
              { id: "themes", label: "Themes", icon: Palette },
            ] as const).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setSection(item.id)}
                className={`flex items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-xs font-medium ${
                  section === item.id ? "bg-accent text-foreground" : "text-muted-foreground hover:bg-accent/50 hover:text-foreground"
                }`}
              >
                <item.icon className="size-3.5" />
                {item.label}
              </button>
            ))}
          </div>
          {section === "plugins" ? (
            <>
              <div className="mb-1 mt-4 px-2 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                Categories
              </div>
              <div className="flex flex-col gap-0.5">
                {(state?.pluginCategories ?? []).map((cat) => {
                  const Icon = CATEGORY_ICONS[cat.id] ?? Puzzle;
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => setPluginCat(cat.id)}
                      className={`flex items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-xs ${
                        pluginCat === cat.id ? "bg-accent font-medium text-foreground" : "text-muted-foreground hover:bg-accent/50 hover:text-foreground"
                      }`}
                    >
                      <Icon className="size-3.5" />
                      {cat.label}
                    </button>
                  );
                })}
              </div>
            </>
          ) : null}
        </nav>

      <div className="flex-1 overflow-y-auto px-6 py-5">
        {section === "plugins" ? (
          <div className="mx-auto max-w-5xl">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
              <p className="text-xs text-muted-foreground">
                Loaded from <code className="rounded bg-muted px-1 py-0.5">{state?.pluginsDir ?? "~/.t3/plugins"}</code>.
                Enabled overlay plugins float on top of the screen.
              </p>
              <input
                value={pluginSearch}
                onChange={(e) => setPluginSearch(e.target.value)}
                placeholder="Search plugins..."
                className="w-60 rounded-md border border-border bg-background px-3 py-1.5 text-xs outline-none focus:border-primary"
              />
            </div>

            {filteredPlugins.length === 0 ? (
              <div className="rounded-xl border border-dashed border-border p-10 text-center text-xs text-muted-foreground">
                No plugins in this category yet. Switch to <strong>Templates</strong> to scaffold one.
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                {filteredPlugins.map((plugin) => {
                  const Icon = CATEGORY_ICONS[plugin.category] ?? Puzzle;
                  return (
                    <div key={plugin.id} className="rounded-xl border border-border p-4 text-xs">
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex min-w-0 items-start gap-3">
                          <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-muted text-foreground">
                            {plugin.icon === "battery" ? <BatteryCharging className="size-5 text-emerald-500" /> : <Icon className="size-5" />}
                          </span>
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5 text-sm font-semibold text-foreground">
                              <span>{plugin.name}</span>
                              <span className="text-[11px] font-normal text-muted-foreground">v{plugin.version}</span>
                            </div>
                            <div className="mt-1 flex flex-wrap gap-1">
                              <span className="rounded bg-muted px-1.5 py-0.5 text-[10px] text-muted-foreground">{plugin.type}</span>
                              <span className="rounded bg-muted px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground">{plugin.fingerprint}</span>
                            </div>
                            <p className="mt-2 text-xs text-muted-foreground">{plugin.description}</p>
                            {plugin.permissions.length > 0 ? (
                              <div className="mt-2 flex flex-wrap gap-1">
                                {plugin.permissions.map((perm) => (
                                  <span key={perm} className="rounded border border-border px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground">{perm}</span>
                                ))}
                              </div>
                            ) : null}
                            {plugin.snapshot ? (
                              <div className="mt-2 rounded-lg bg-muted/60 px-2.5 py-1.5 text-xs">
                                <span className={`font-semibold ${toneClass(plugin.snapshot.tone)}`}>{plugin.snapshot.value}</span>
                                {plugin.snapshot.detail ? <span className="ml-2 text-muted-foreground">{plugin.snapshot.detail}</span> : null}
                              </div>
                            ) : null}
                            {plugin.needsApproval ? (
                              <div className="mt-2 flex items-center gap-1 text-[11px] text-amber-500">
                                <ShieldAlert className="size-3.5" />
                                Code changed — approve fingerprint to run.
                              </div>
                            ) : null}
                            {plugin.error ? <div className="mt-1 text-[11px] text-red-500">{plugin.error}</div> : null}
                          </div>
                        </div>
                        <div className="flex shrink-0 flex-col gap-1.5">
                          {plugin.enabled && !plugin.needsApproval ? (
                            <button
                              type="button"
                              onClick={() => void mutate(`/api/extensions/plugins/${plugin.id}/disable`, plugin.id)}
                              className="rounded-md border border-border px-3 py-1 text-xs font-medium hover:bg-accent"
                            >
                              Disable
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => void mutate(`/api/extensions/plugins/${plugin.id}/enable`, plugin.id)}
                              className="rounded-md bg-primary px-3 py-1 text-xs font-medium text-primary-foreground hover:opacity-90"
                            >
                              {plugin.needsApproval ? "Approve" : "Enable"}
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => void mutate(`/api/extensions/plugins/${plugin.id}/refresh`, plugin.id)}
                            className="rounded-md border border-border px-3 py-1 text-xs text-muted-foreground hover:bg-accent hover:text-foreground"
                          >
                            Refresh
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        ) : null}

        {section === "templates" ? (
          <div className="mx-auto max-w-5xl">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <p className="text-xs text-muted-foreground">
                All 10 Orca authoring templates. Content-only plugins enable instantly; code plugins require fingerprint approval.
              </p>
              <input
                value={newPluginName}
                onChange={(e) => setNewPluginName(e.target.value)}
                placeholder="Plugin name (optional)"
                className="w-60 rounded-md border border-border bg-background px-3 py-1.5 text-xs outline-none focus:border-primary"
              />
            </div>
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
              {(state?.pluginTemplates ?? []).map((tpl) => {
                const Icon = CATEGORY_ICONS[tpl.category] ?? Puzzle;
                return (
                  <button
                    key={tpl.id}
                    type="button"
                    onClick={() => void createPluginFromTemplate(tpl.id)}
                    disabled={busyId === `tpl-${tpl.id}`}
                    className="flex flex-col gap-2 rounded-xl border border-border p-4 text-left transition-colors hover:border-primary/50 hover:bg-accent/40 disabled:opacity-50"
                  >
                    <div className="flex items-center gap-2.5">
                      <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-muted text-foreground">
                        <Icon className="size-4" />
                      </span>
                      <div>
                        <div className="text-sm font-semibold text-foreground">{tpl.name}</div>
                        <div className="flex items-center gap-1.5 text-[10px] text-muted-foreground">
                          <span className="font-mono">{tpl.id}</span>
                          <span>·</span>
                          <span>{tpl.contentOnly ? "content-only" : "code"}</span>
                        </div>
                      </div>
                    </div>
                    <p className="text-xs text-muted-foreground">{tpl.description}</p>
                  </button>
                );
              })}
            </div>
          </div>
        ) : null}

        {section === "themes" ? (
          <div className="mx-auto max-w-5xl">
            <p className="mb-4 text-xs text-muted-foreground">
              Click any theme to apply it across the app.
            </p>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {(state?.themePresets ?? []).map((preset) => {
                const active = state?.activeTheme === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => void mutate("/api/extensions/theme", `theme-${preset.id}`, { themeId: preset.id })}
                    className={`flex flex-col gap-3 rounded-xl border p-4 text-left transition-all ${
                      active ? "border-primary ring-2 ring-primary/30" : "border-border hover:border-primary/40 hover:bg-accent/30"
                    }`}
                  >
                    <div
                      className="flex h-28 flex-col justify-between rounded-lg border border-border/50 p-3"
                      style={{ backgroundColor: preset.bg, color: preset.fg }}
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-sm font-semibold">{preset.name}</span>
                        <span className="size-4 rounded-full" style={{ backgroundColor: preset.accent }} />
                      </div>
                      <div className="flex gap-1.5">
                        <span className="h-2 w-12 rounded-full opacity-40" style={{ backgroundColor: preset.fg }} />
                        <span className="h-2 w-8 rounded-full" style={{ backgroundColor: preset.accent }} />
                      </div>
                    </div>
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium capitalize text-muted-foreground">{preset.mode}</span>
                      {active ? (
                        <span className="flex items-center gap-1 font-medium text-primary">
                          <Check className="size-3.5" />
                          Active
                        </span>
                      ) : (
                        <span className="text-muted-foreground">Apply</span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        ) : null}
      </div>
      </div>
    </SidebarInset>
  );
});
