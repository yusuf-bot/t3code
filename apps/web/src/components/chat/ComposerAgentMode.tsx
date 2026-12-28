/* oxlint-disable t3code/no-untranslated-copy, t3code/no-native-title-tooltip, t3code/no-unreasoned-state-sync -- Fork-specific OpenCode-style agent mode switcher uses concise English labels. */
import { ChevronDownIcon } from "lucide-react";
import { memo, useEffect, useRef, useState } from "react";

export interface AgentModeDef {
  id: string;
  label: string;
  badge: string;
  modelHint: string;
  description: string;
  dotClass: string;
  directive: string;
}

export const AGENT_MODES: readonly AgentModeDef[] = [
  {
    id: "default",
    label: "Build",
    badge: "Build",
    modelHint: "Thread default",
    description: "Normal direct execution using the thread's selected model.",
    dotClass: "bg-muted-foreground/50",
    directive: "",
  },
  {
    id: "orchestrator",
    label: "Orchestrator",
    badge: "Orch",
    modelHint: "Selected model · thin lead",
    description: "Plans concisely and delegates coding, research, review, and QA to subagents.",
    dotClass: "bg-purple-400",
    directive:
      "[Agent: orchestrator] Act as a thin top-level Orchestrator. Clarify & plan briefly (2-5 bullets), delegate coding to `coder` (opencode-go/deepseek-v4.1-flash), research to `researcher` (live free/infinite opencode-go), adversarial review to `devils-advocate` (opencode-go/deepseek-v4.1-flash), and verification to `qa-engineer` (live free/infinite opencode-go) using subagent/delegate_task. Do trivial 1-2 step lookups yourself; verify and synthesize subagent results.",
  },
  {
    id: "coder",
    label: "Coder",
    badge: "Coder",
    modelHint: "opencode-go/deepseek-v4.1-flash",
    description: "Focused multi-file implementation, refactors, and bug fixes.",
    dotClass: "bg-cyan-400",
    directive:
      "[Agent: coder] Work strictly as the specialist Coder/Implementer. Read relevant files first, make the smallest clean change matching repo style, run relevant lint/typecheck/tests, and return a concise summary of files changed and verification results. Never spawn subagents.",
  },
  {
    id: "researcher",
    label: "Researcher",
    badge: "Research",
    modelHint: "opencode-go free/infinite",
    description: "Read-only codebase survey, log mining, and docs lookup.",
    dotClass: "bg-emerald-400",
    directive:
      "[Agent: researcher] Work strictly read-only as the specialist Researcher. Never edit, write, or delete files. Gather concrete evidence with file paths, line numbers, and exact findings.",
  },
  {
    id: "devils-advocate",
    label: "Devil's Advocate",
    badge: "Review",
    modelHint: "opencode-go/deepseek-v4.1-flash",
    description: "Adversarial review for bugs, edge cases, security, and simpler designs.",
    dotClass: "bg-pink-400",
    directive:
      "[Agent: devils-advocate] Review adversarially. Hunt for edge cases, security risks, race conditions, broken assumptions, regressions, and simpler alternatives. Rank findings by severity with concrete file/line references.",
  },
  {
    id: "qa-engineer",
    label: "QA Engineer",
    badge: "QA",
    modelHint: "opencode-go free/infinite",
    description: "Writes and runs tests, typechecks, linters, and reproduces fixes.",
    dotClass: "bg-amber-300",
    directive:
      "[Agent: qa-engineer] Act as the specialist QA Engineer. Verify acceptance criteria by running tests, linters, typechecks, and targeted reproductions. Report exact pass/fail evidence and uncovered gaps.",
  },
];

const STORAGE_KEY = "t3:active-agent-mode-v2";
const CHANGE_EVENT = "t3:agent-mode-changed";

let currentAgentId = "orchestrator";
try {
  const saved = window.localStorage.getItem(STORAGE_KEY);
  if (saved && AGENT_MODES.some((a) => a.id === saved)) {
    currentAgentId = saved;
  }
} catch {
  // Ignore storage errors.
}

export function getActiveAgentMode(): AgentModeDef {
  return AGENT_MODES.find((a) => a.id === currentAgentId) ?? AGENT_MODES[1]!;
}

export function setActiveAgentMode(id: string): void {
  if (!AGENT_MODES.some((a) => a.id === id)) return;
  currentAgentId = id;
  try {
    window.localStorage.setItem(STORAGE_KEY, id);
  } catch {
    // Ignore storage errors.
  }
  window.dispatchEvent(new Event(CHANGE_EVENT));
  void fetch("/api/extensions/agents/select", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ agentId: id }),
  }).catch(() => {});
}

export function cycleActiveAgentMode(reverse = false): AgentModeDef {
  const idx = AGENT_MODES.findIndex((a) => a.id === currentAgentId);
  const delta = reverse ? -1 : 1;
  const next = AGENT_MODES[(idx + delta + AGENT_MODES.length) % AGENT_MODES.length]!;
  setActiveAgentMode(next.id);
  return next;
}

/** Prepends the selected agent role directive when sending a prompt in a non-default mode. */
export function applyActiveAgentMode(prompt: string): string {
  const mode = getActiveAgentMode();
  if (!mode.directive || prompt.trimStart().startsWith("[Agent:")) return prompt;
  return `${mode.directive}

${prompt}`;
}

export const ComposerAgentModeChip = memo(function ComposerAgentModeChip() {
  const [modeId, setModeId] = useState(currentAgentId);
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const sync = () => setModeId(currentAgentId);
    window.addEventListener(CHANGE_EVENT, sync);
    return () => window.removeEventListener(CHANGE_EVENT, sync);
  }, []);

  // OpenCode-style Tab / Shift+Tab cycling while focused inside the composer (skip when menu popups are open).
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Tab" || e.ctrlKey || e.metaKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      if (!target) return;
      const inComposer =
        Boolean(target.closest("[data-composer-editor]")) ||
        Boolean(target.closest(".ProseMirror")) ||
        Boolean(target.closest("[data-slot='composer-surface']"));
      if (!inComposer) return;
      // Don't hijack Tab when slash/@ autocomplete menu or dialog is open.
      if (document.querySelector("[data-composer-command-menu], [role='listbox']")) return;
      e.preventDefault();
      e.stopPropagation();
      cycleActiveAgentMode(e.shiftKey);
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, []);

  useEffect(() => {
    if (!open) return;
    const onClick = (e: MouseEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    window.addEventListener("mousedown", onClick);
    return () => window.removeEventListener("mousedown", onClick);
  }, [open]);

  const active = AGENT_MODES.find((a) => a.id === modeId) ?? AGENT_MODES[0]!;

  return (
    <div ref={rootRef} className="relative inline-flex items-center">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-md border border-border/70 bg-muted/40 px-2 text-2xs font-medium text-foreground transition-colors hover:bg-accent"
        title={`Agent mode: ${active.label} (${active.modelHint}): press Tab in composer to cycle`}
      >
        <span className={`size-2 rounded-full ${active.dotClass}`} />
        <span>{active.badge}</span>
        <ChevronDownIcon className="size-3 text-muted-foreground" />
      </button>

      {open ? (
        <div className="absolute bottom-9 left-0 z-[120] w-64 rounded-xl border border-border bg-popover p-1.5 shadow-xl">
          <div className="mb-1 flex items-center justify-between px-2 py-0.5 text-3xs text-muted-foreground">
            <span className="font-semibold uppercase tracking-wider">Agent Mode</span>
            <span>Tab to cycle</span>
          </div>
          {AGENT_MODES.map((agent) => {
            const isSelected = agent.id === modeId;
            return (
              <button
                key={agent.id}
                type="button"
                onClick={() => {
                  setActiveAgentMode(agent.id);
                  setOpen(false);
                }}
                className={`flex w-full cursor-pointer flex-col gap-0.5 rounded-lg px-2 py-1.5 text-left transition-colors ${
                  isSelected ? "bg-accent text-foreground" : "hover:bg-accent/50"
                }`}
              >
                <div className="flex items-center justify-between gap-2 text-xs font-medium">
                  <span className="flex items-center gap-1.5">
                    <span className={`size-2 rounded-full ${agent.dotClass}`} />
                    {agent.label}
                  </span>
                  <span className="truncate text-3xs font-normal text-muted-foreground">
                    {agent.modelHint}
                  </span>
                </div>
                <span className="text-3xs leading-snug text-muted-foreground">
                  {agent.description}
                </span>
              </button>
            );
          })}
        </div>
      ) : null}
    </div>
  );
});
