import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/shell";

export type FactoryThreadKind = "needs" | "quiet" | "work" | "done";

export interface FactoryThreadStatus {
  readonly kind: FactoryThreadKind;
  readonly quietMinutes: number;
}

export interface FactoryQuotaSnapshot {
  readonly host: string;
  readonly generatedAt: string;
  readonly today: {
    readonly freshTokens: number;
    readonly cachedTokens: number;
    readonly cacheHitPct: number;
    readonly costUsd: number;
    readonly cacheSavingsUsd: number;
    readonly sessions: number;
  };
  readonly week: {
    readonly freshTokens: number;
    readonly cachedTokens: number;
    readonly cacheHitPct: number;
    readonly costUsd: number;
    readonly cacheSavingsUsd: number;
    readonly sessions: number;
  };
  readonly providers: ReadonlyArray<{
    readonly provider: string;
    readonly freshTokens: number;
    readonly cachedTokens: number;
    readonly cacheHitPct: number;
    readonly costUsd: number;
    readonly burnFreshPerDay: number;
  }>;
  readonly recommendations: ReadonlyArray<string>;
}

const DEFAULT_STALL_MINUTES = 5;

export function quietForMinutes(
  lastSignIso: string | null | undefined,
  nowMs: number,
  thresholdMinutes = DEFAULT_STALL_MINUTES,
): number {
  if (!lastSignIso) return 0;
  const signMs = Date.parse(lastSignIso);
  if (!Number.isFinite(signMs) || signMs <= 0) return 0;
  const mins = Math.floor((nowMs - signMs) / 60_000);
  return mins >= thresholdMinutes ? mins : 0;
}

export function classifyFactoryThread(
  thread: EnvironmentThreadShell,
  nowMs: number,
  thresholdMinutes = DEFAULT_STALL_MINUTES,
): FactoryThreadStatus {
  if (
    thread.hasPendingApprovals ||
    thread.hasPendingUserInput ||
    thread.pendingSubagentRequest != null
  ) {
    return { kind: "needs", quietMinutes: 0 };
  }
  const st = thread.runtime?.status;
  const running =
    thread.remoteWorking === true ||
    st === "running" ||
    st === "starting" ||
    st === "preparing" ||
    st === "queued" ||
    st === "waiting";
  if (running) {
    const quietMinutes = quietForMinutes(
      thread.updatedAt || thread.createdAt,
      nowMs,
      thresholdMinutes,
    );
    if (quietMinutes > 0) {
      return { kind: "quiet", quietMinutes };
    }
    return { kind: "work", quietMinutes: 0 };
  }
  return { kind: "done", quietMinutes: 0 };
}

let cachedQuota: { at: number; data: FactoryQuotaSnapshot } | null = null;

function quotaApiUrl(): string {
  if (typeof window !== "undefined") {
    const { protocol, hostname, port, origin } = window.location;
    if (port === "3776" && origin) return `${origin}/api/factory/quota`;
    if ((protocol === "http:" || protocol === "https:") && hostname) {
      return `${protocol}//${hostname}:3775/api/factory/quota`;
    }
  }
  return "http://127.0.0.1:3775/api/factory/quota";
}

export async function fetchFactoryQuota(force = false): Promise<FactoryQuotaSnapshot | null> {
  const now = Date.now();
  if (!force && cachedQuota && now - cachedQuota.at < 60_000) {
    return cachedQuota.data;
  }
  try {
    const res = await fetch(quotaApiUrl());
    if (!res.ok) return cachedQuota?.data ?? null;
    const data = (await res.json()) as FactoryQuotaSnapshot;
    cachedQuota = { at: now, data };
    return data;
  } catch {
    return cachedQuota?.data ?? null;
  }
}

export function getCachedFactoryQuota(): FactoryQuotaSnapshot | null {
  return cachedQuota?.data ?? null;
}

export function isOpenFactoryPluginEnabled(): boolean {
  try {
    const raw = window.localStorage.getItem("t3:extensions-v2");
    if (!raw) return true;
    const parsed = JSON.parse(raw) as { disabledPlugins?: string[] };
    return !(parsed.disabledPlugins ?? []).includes("openfactory-monitor");
  } catch {
    return true;
  }
}
