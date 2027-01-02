/* oxlint-disable t3code/no-untranslated-copy, t3code/no-native-title-tooltip -- Mobile home view uses concise English labels. */
import { scopeProjectRef, scopeThreadRef } from "@t3tools/client-runtime/environment";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/shell";
import { useNavigate } from "@tanstack/react-router";
import { useMessages } from "gt-react";
import {
  BarChart2Icon,
  ChevronDownIcon,
  ChevronRightIcon,
  LaptopIcon,
  ListFilterIcon,
  MessageSquareIcon,
  PuzzleIcon,
  SearchIcon,
  ServerIcon,
  SettingsIcon,
  SquarePenIcon,
  XIcon,
} from "lucide-react";
import { useEffect, useState } from "react";

import { pickHomeProject } from "../../homeDraft";
import { useNewThreadHandler } from "../../hooks/useHandleNewThread";
import {
  classifyFactoryThread,
  fetchFactoryQuota,
  isOpenFactoryPluginEnabled,
  type FactoryQuotaSnapshot,
} from "../../lib/factoryPulse";
import { readNewThreadProjectRef } from "../../lib/newThreadProject";
import { useProjects, useVisibleThreadShells } from "../../state/entities";
import {
  useConnectedEnvironmentIds,
  useEnvironments,
  usePrimaryEnvironment,
} from "../../state/environments";
import { buildThreadRouteParams } from "../../threadRoutes";
import { resolveThreadStatusPill } from "../Sidebar.logic";
import { SidebarBots } from "../sidebar/SidebarExtensions";
import { SidebarInset } from "../ui/sidebar";

function formatShortAge(iso: string | null | undefined): string {
  if (!iso) return "";
  const ms = Date.now() - Date.parse(iso);
  if (!Number.isFinite(ms) || ms < 0) return "";
  const mins = Math.floor(ms / 60_000);
  if (mins < 1) return "now";
  if (mins < 60) return `${mins}m`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h`;
  const days = Math.floor(hours / 24);
  if (days < 30) return `${days}d`;
  return `${Math.floor(days / 30)}mo`;
}

function projectInitials(name: string | undefined): string | null {
  if (!name) return null;
  const cleaned = name.trim();
  if (!cleaned || cleaned.toLowerCase() === "no project") return null;
  const parts = cleaned.split(/[\s/_-]+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0]?.[0] ?? ""}${parts[1]?.[0] ?? ""}`.toUpperCase();
  }
  return cleaned.slice(0, 2).toUpperCase();
}

function isThreadActivelyWorking(thread: EnvironmentThreadShell): boolean {
  const st = thread.runtime?.status;
  return (
    thread.remoteWorking === true ||
    thread.hasPendingApprovals ||
    thread.hasPendingUserInput ||
    thread.pendingSubagentRequest != null ||
    st === "running" ||
    st === "starting" ||
    st === "preparing" ||
    st === "queued" ||
    st === "waiting"
  );
}

export function MobileHomeView() {
  const navigate = useNavigate();
  const m = useMessages();
  const threads = useVisibleThreadShells();
  const projects = useProjects();
  const { environments } = useEnvironments();
  const connectedIds = useConnectedEnvironmentIds();
  const primary = usePrimaryEnvironment();
  const handleNewThread = useNewThreadHandler();

  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [envFilter, setEnvFilter] = useState<string>("all");
  const [settledExpanded, setSettledExpanded] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [quota, setQuota] = useState<FactoryQuotaSnapshot | null>(null);
  const factoryPluginOn = isOpenFactoryPluginEnabled();

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- maintains 30s stall clock timer and fetches OpenFactory quota snapshot while mounted
  useEffect(() => {
    if (!factoryPluginOn) return;
    void fetchFactoryQuota().then((snap) => {
      if (snap) setQuota(snap);
    });
    const timer = window.setInterval(() => {
      if (document.hidden) return;
      setNowMs(Date.now());
    }, 30_000);
    return () => window.clearInterval(timer);
  }, [factoryPluginOn]);

  const envLabelMap = new Map<string, string>();
  for (const env of environments) {
    envLabelMap.set(env.environmentId, env.label || env.environmentId.slice(0, 8));
  }

  const projectMap = new Map<string, string>();
  for (const project of projects) {
    const folder = project.workspaceRoot.split("/").filter(Boolean).at(-1) ?? "";
    projectMap.set(`${project.environmentId}:${project.id}`, folder);
  }

  const envIdSet = new Set<string>();
  for (const env of environments) {
    envIdSet.add(env.environmentId);
  }
  for (const thread of threads) {
    envIdSet.add(thread.environmentId);
  }
  const envChoices = ["all", ...Array.from(envIdSet)];

  const needle = query.trim().toLowerCase();
  const filteredThreads = [...threads]
    .filter((thread) => {
      if (envFilter !== "all" && thread.environmentId !== envFilter) return false;
      if (!needle) return true;
      const envName = (envLabelMap.get(thread.environmentId) ?? "").toLowerCase();
      const projName = (
        projectMap.get(`${thread.environmentId}:${thread.projectId}`) ?? ""
      ).toLowerCase();
      return (
        thread.title.toLowerCase().includes(needle) ||
        envName.includes(needle) ||
        projName.includes(needle)
      );
    })
    .toSorted(
      (a, b) => Date.parse(b.updatedAt || b.createdAt) - Date.parse(a.updatedAt || a.createdAt),
    );

  const stalledThreads = factoryPluginOn
    ? filteredThreads.filter((thread) => classifyFactoryThread(thread, nowMs).kind === "quiet")
    : [];
  const stalledIds = new Set(stalledThreads.map((t) => `${t.environmentId}:${t.id}`));
  const workingThreads = filteredThreads.filter(
    (thread) =>
      isThreadActivelyWorking(thread) && !stalledIds.has(`${thread.environmentId}:${thread.id}`),
  );
  const settledThreads = filteredThreads.filter(
    (thread) => !isThreadActivelyWorking(thread) && thread.settledAt != null,
  );
  const activeThreads = filteredThreads.filter(
    (thread) => !isThreadActivelyWorking(thread) && thread.settledAt == null,
  );

  const homeProject = pickHomeProject({
    projects,
    threads,
    connectedEnvironmentIds: connectedIds,
    primary,
  });

  const cycleEnvFilter = () => {
    if (envChoices.length <= 1) return;
    const idx = envChoices.indexOf(envFilter);
    const next = envChoices[(idx + 1) % envChoices.length] ?? "all";
    setEnvFilter(next);
  };

  const startNewThread = () => {
    if (!homeProject) return;
    const projectRef = scopeProjectRef(homeProject.environmentId, homeProject.id);
    void handleNewThread(readNewThreadProjectRef(projectRef));
  };

  const renderThreadRow = (thread: EnvironmentThreadShell) => {
    const envName = envLabelMap.get(thread.environmentId) ?? "local";
    const projName = projectMap.get(`${thread.environmentId}:${thread.projectId}`);
    const initials = projectInitials(projName);
    const isRemote = envName.includes("instance") || envName.includes("t3os");
    const age = formatShortAge(thread.updatedAt || thread.createdAt);
    const statusPill = resolveThreadStatusPill({ thread });
    const statusLabel = statusPill ? m(statusPill.label) : null;

    return (
      <button
        key={`${thread.environmentId}:${thread.id}`}
        type="button"
        onClick={() => {
          const ref = scopeThreadRef(thread.environmentId, thread.id);
          void navigate({
            to: "/$environmentId/$threadId",
            params: buildThreadRouteParams(ref),
          });
        }}
        className="flex w-full cursor-pointer touch-manipulation items-start gap-3 px-4 py-3.5 text-left transition-colors active:bg-accent/60"
      >
        <div className="relative mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-md bg-accent/80 text-xs font-semibold text-foreground">
          {initials ? initials : <MessageSquareIcon className="size-4 text-muted-foreground" />}
          {statusPill ? (
            <span
              className={`absolute -right-0.5 -top-0.5 size-2.5 rounded-full ring-2 ring-card ${statusPill.dotClass} ${statusPill.pulse ? "animate-pulse" : ""}`}
            />
          ) : null}
        </div>

        <div className="min-w-0 flex-1">
          <div className="line-clamp-2 text-base font-medium leading-snug text-foreground">
            {thread.title || "Untitled thread"}
          </div>
          <div className="mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs text-muted-foreground">
            {isRemote ? (
              <ServerIcon className="size-3.5 shrink-0" />
            ) : (
              <LaptopIcon className="size-3.5 shrink-0" />
            )}
            <span className="truncate">{envName}</span>
            {statusPill && statusLabel ? (
              <span
                className={`inline-flex items-center gap-1 font-medium ${statusPill.colorClass}`}
              >
                <span>·</span>
                <span
                  className={`size-1.5 rounded-full ${statusPill.dotClass} ${statusPill.pulse ? "animate-pulse" : ""}`}
                />
                <span>{statusLabel}</span>
              </span>
            ) : null}
          </div>
        </div>

        <div className="flex shrink-0 flex-col items-end gap-1.5 pt-0.5">
          <span className="text-xs text-muted-foreground">{age}</span>
        </div>
      </button>
    );
  };

  return (
    <SidebarInset className="relative flex h-dvh flex-col overflow-hidden">
      {/* Top Bar: T3 Code + Search + Filter */}
      <header className="flex h-14 shrink-0 items-center justify-between px-4">
        <div className="flex items-baseline gap-1.5 text-xl tracking-tight select-none">
          <span className="font-bold text-foreground">T3</span>
          <span className="font-normal text-muted-foreground">Code</span>
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => {
              setSearchOpen((prev) => !prev);
              if (searchOpen) setQuery("");
            }}
            className="flex size-10 cursor-pointer touch-manipulation items-center justify-center rounded-full text-foreground/85 hover:bg-accent"
            aria-label="Search threads"
          >
            {searchOpen ? <XIcon className="size-5" /> : <SearchIcon className="size-5" />}
          </button>
          <button
            type="button"
            onClick={cycleEnvFilter}
            className={`flex size-10 cursor-pointer touch-manipulation items-center justify-center rounded-full hover:bg-accent ${
              envFilter !== "all" ? "bg-accent text-primary" : "text-foreground/85"
            }`}
            aria-label="Filter by machine"
            title={envFilter === "all" ? "All machines" : (envLabelMap.get(envFilter) ?? envFilter)}
          >
            <ListFilterIcon className="size-5" />
          </button>
        </div>
      </header>

      {searchOpen ? (
        <div className="shrink-0 px-4 pb-2">
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search threads or machines..."
            autoFocus
            className="h-10 w-full rounded-xl border border-border/70 bg-card px-3 text-base text-foreground outline-none placeholder:text-muted-foreground focus:border-primary"
          />
        </div>
      ) : null}

      {/* Machine / Environment Pills */}
      <div className="flex shrink-0 items-center gap-1.5 overflow-x-auto px-3 pb-2">
        {envChoices.map((id) => {
          const active = envFilter === id;
          const label = id === "all" ? "All" : (envLabelMap.get(id) ?? id.slice(0, 8));
          const isOnline = id === "all" || connectedIds.includes(id as never);
          return (
            <button
              key={id}
              type="button"
              onClick={() => setEnvFilter(id)}
              className={`flex shrink-0 cursor-pointer touch-manipulation items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium ${
                active
                  ? "border-primary bg-primary/15 text-foreground"
                  : "border-border/60 bg-card/50 text-muted-foreground"
              }`}
            >
              {id !== "all" ? (
                <span
                  className={`size-1.5 rounded-full ${isOnline ? "bg-success" : "bg-muted-foreground/50"}`}
                />
              ) : null}
              <span>{label}</span>
            </button>
          );
        })}
        {envChoices.length <= 2 ? (
          <button
            type="button"
            onClick={() => void navigate({ to: "/settings" })}
            className="shrink-0 cursor-pointer touch-manipulation rounded-full border border-dashed border-border/70 px-3 py-1 text-xs text-muted-foreground"
          >
            + Link envs
          </button>
        ) : null}
      </div>

      {/* Scrollable Home Content: OpenFactory Plugin + Bots + Stalled + Working + Active + Settled */}
      <div className="scrollbar-gutter-both min-h-0 flex-1 overflow-y-auto px-3 pb-28">
        {factoryPluginOn && quota ? (
          <button
            type="button"
            onClick={() => void navigate({ to: "/usage" })}
            className="mb-3 flex w-full cursor-pointer touch-manipulation items-center justify-between rounded-2xl border border-border/40 bg-card/50 px-3.5 py-2.5 text-left text-xs"
          >
            <div className="min-w-0">
              <div className="font-semibold text-foreground">
                OpenFactory · ${quota.week.costUsd.toFixed(2)} (7d) · {quota.week.cacheHitPct}%
                cache hit
              </div>
              <div className="truncate text-3xs text-muted-foreground">
                ${quota.week.cacheSavingsUsd.toFixed(2)} saved · 24/7 bots $0 ∞ Go
              </div>
            </div>
            <span className="shrink-0 rounded-full bg-success/15 px-2 py-0.5 text-3xs font-medium text-success">
              Plugin
            </span>
          </button>
        ) : null}

        <div className="mb-3 rounded-2xl border border-border/40 bg-card/40">
          <SidebarBots />
        </div>

        {stalledThreads.length > 0 ? (
          <div className="mb-3">
            <div className="mb-1 px-1">
              <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-error">
                <span className="size-2 rounded-full bg-error" />
                Gone quiet / Stalled ({stalledThreads.length})
              </div>
              <div className="text-3xs text-muted-foreground">
                No output for &gt;5 min · tap a thread to nudge, stop, or hand off model
              </div>
            </div>
            <div className="divide-y divide-border/30 overflow-hidden rounded-2xl border border-error/40 bg-card/50">
              {stalledThreads.map((thread) => renderThreadRow(thread))}
            </div>
          </div>
        ) : null}

        {workingThreads.length > 0 ? (
          <div className="mb-3">
            <div className="mb-1.5 flex items-center gap-2 px-1 text-xs font-semibold uppercase tracking-wider text-warning">
              <span className="size-2 animate-pulse rounded-full bg-warning" />
              Working ({workingThreads.length})
            </div>
            <div className="divide-y divide-border/30 overflow-hidden rounded-2xl border border-warning/30 bg-card/50">
              {workingThreads.map((thread) => renderThreadRow(thread))}
            </div>
          </div>
        ) : null}

        <div className="divide-y divide-border/30 overflow-hidden rounded-2xl border border-border/40 bg-card/40">
          {activeThreads.length === 0 &&
          workingThreads.length === 0 &&
          settledThreads.length === 0 ? (
            <div className="px-4 py-10 text-center text-sm text-muted-foreground">
              No threads found. Tap the compose button to start one.
            </div>
          ) : activeThreads.length === 0 ? (
            <div className="px-4 py-5 text-center text-xs text-muted-foreground">
              All caught up! Expand Settled below to see older threads.
            </div>
          ) : (
            activeThreads.map((thread) => renderThreadRow(thread))
          )}
        </div>

        {settledThreads.length > 0 ? (
          <div className="mt-3">
            <button
              type="button"
              onClick={() => setSettledExpanded((prev) => !prev)}
              className="mb-1.5 flex w-full cursor-pointer touch-manipulation items-center justify-between px-1 py-1 text-xs font-semibold uppercase tracking-wider text-muted-foreground"
            >
              <span className="flex items-center gap-1.5">
                {settledExpanded ? (
                  <ChevronDownIcon className="size-3.5" />
                ) : (
                  <ChevronRightIcon className="size-3.5" />
                )}
                Settled ({settledThreads.length})
              </span>
            </button>
            {settledExpanded ? (
              <div className="divide-y divide-border/30 overflow-hidden rounded-2xl border border-border/30 bg-card/30">
                {settledThreads.map((thread) => renderThreadRow(thread))}
              </div>
            ) : null}
          </div>
        ) : null}
      </div>

      {/* Floating Bottom Pill Dock + New Thread FAB */}
      <div
        className="pointer-events-none fixed inset-x-4 bottom-0 z-30 flex items-center justify-between gap-3"
        style={{ paddingBottom: "max(1rem, env(safe-area-inset-bottom))" }}
      >
        <nav
          aria-label="Mobile navigation"
          className="pointer-events-auto flex items-center gap-1 rounded-full border border-border/60 bg-card/95 p-1.5 shadow-xl"
        >
          <button
            type="button"
            onClick={() => void navigate({ to: "/" })}
            className="flex size-11 cursor-pointer touch-manipulation items-center justify-center rounded-full bg-accent text-foreground"
            aria-label="Threads"
          >
            <MessageSquareIcon className="size-5" />
          </button>
          <button
            type="button"
            onClick={() => void navigate({ to: "/plugins" })}
            className="flex size-11 cursor-pointer touch-manipulation items-center justify-center rounded-full text-muted-foreground active:bg-accent active:text-foreground"
            aria-label="Plugins & Themes"
          >
            <PuzzleIcon className="size-5" />
          </button>
          <button
            type="button"
            onClick={() => void navigate({ to: "/usage" })}
            className="flex size-11 cursor-pointer touch-manipulation items-center justify-center rounded-full text-muted-foreground active:bg-accent active:text-foreground"
            aria-label="Usage"
          >
            <BarChart2Icon className="size-5" />
          </button>
          <button
            type="button"
            onClick={() => void navigate({ to: "/settings" })}
            className="flex size-11 cursor-pointer touch-manipulation items-center justify-center rounded-full text-muted-foreground active:bg-accent active:text-foreground"
            aria-label="Settings"
          >
            <SettingsIcon className="size-5" />
          </button>
        </nav>

        <button
          type="button"
          onClick={startNewThread}
          disabled={!homeProject}
          className="pointer-events-auto flex size-14 cursor-pointer touch-manipulation items-center justify-center rounded-2xl bg-primary text-primary-foreground shadow-xl transition-transform active:scale-95 disabled:opacity-50"
          aria-label="New thread"
        >
          <SquarePenIcon className="size-6" />
        </button>
      </div>
    </SidebarInset>
  );
}
