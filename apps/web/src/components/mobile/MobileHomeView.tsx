/* oxlint-disable t3code/no-untranslated-copy, t3code/no-native-title-tooltip -- Mobile home view uses concise English labels. */
import { scopeProjectRef, scopeThreadRef } from "@t3tools/client-runtime/environment";
import { useNavigate } from "@tanstack/react-router";
import {
  BarChart2Icon,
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
import { useState } from "react";

import { pickHomeProject } from "../../homeDraft";
import { useNewThreadHandler } from "../../hooks/useHandleNewThread";
import { readNewThreadProjectRef } from "../../lib/newThreadProject";
import { useProjects, useVisibleThreadShells } from "../../state/entities";
import {
  useConnectedEnvironmentIds,
  useEnvironments,
  usePrimaryEnvironment,
} from "../../state/environments";
import { buildThreadRouteParams } from "../../threadRoutes";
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

export function MobileHomeView() {
  const navigate = useNavigate();
  const threads = useVisibleThreadShells();
  const projects = useProjects();
  const { environments } = useEnvironments();
  const connectedIds = useConnectedEnvironmentIds();
  const primary = usePrimaryEnvironment();
  const handleNewThread = useNewThreadHandler();

  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [envFilter, setEnvFilter] = useState<string>("all");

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

  return (
    <SidebarInset className="relative flex h-dvh flex-col overflow-hidden">
      {/* Top Bar: T3 Code + Search + Filter (matching T3 Code Mobile) */}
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

      {envFilter !== "all" ? (
        <div className="flex shrink-0 items-center justify-between px-4 pb-2 text-xs text-muted-foreground">
          <span>Filtered: {envLabelMap.get(envFilter) ?? envFilter}</span>
          <button
            type="button"
            onClick={() => setEnvFilter("all")}
            className="cursor-pointer font-medium text-primary"
          >
            Clear
          </button>
        </div>
      ) : null}

      {/* Scrollable Home Content: Bots strip + Rounded Thread List Card */}
      <div className="scrollbar-gutter-both min-h-0 flex-1 overflow-y-auto px-3 pb-28">
        <div className="mb-3 rounded-2xl border border-border/40 bg-card/40">
          <SidebarBots />
        </div>

        <div className="divide-y divide-border/30 overflow-hidden rounded-2xl border border-border/40 bg-card/40">
          {filteredThreads.length === 0 ? (
            <div className="px-4 py-10 text-center text-sm text-muted-foreground">
              No threads found. Tap the compose button to start one.
            </div>
          ) : (
            filteredThreads.map((thread) => {
              const envName = envLabelMap.get(thread.environmentId) ?? "local";
              const projName = projectMap.get(`${thread.environmentId}:${thread.projectId}`);
              const initials = projectInitials(projName);
              const isRemote = envName.includes("instance") || envName.includes("t3os");
              const age = formatShortAge(thread.updatedAt || thread.createdAt);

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
                  <div className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-md bg-accent/80 text-xs font-semibold text-foreground">
                    {initials ? (
                      initials
                    ) : (
                      <MessageSquareIcon className="size-4 text-muted-foreground" />
                    )}
                  </div>

                  <div className="min-w-0 flex-1">
                    <div className="line-clamp-2 text-base font-medium leading-snug text-foreground">
                      {thread.title || "Untitled thread"}
                    </div>
                    <div className="mt-1 flex items-center gap-1.5 text-xs text-muted-foreground">
                      {isRemote ? (
                        <ServerIcon className="size-3.5 shrink-0" />
                      ) : (
                        <LaptopIcon className="size-3.5 shrink-0" />
                      )}
                      <span className="truncate">{envName}</span>
                    </div>
                  </div>

                  <div className="flex shrink-0 flex-col items-end gap-1.5 pt-0.5">
                    <span className="text-xs text-muted-foreground">{age}</span>
                  </div>
                </button>
              );
            })
          )}
        </div>
      </div>

      {/* Floating Bottom Pill Dock + New Thread FAB (exact T3 Code Mobile layout) */}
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
