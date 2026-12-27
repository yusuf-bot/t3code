// oxlint-disable effecttsgo/node-builtin-import -- The battery widget shells out to the system ssh client.
import * as NodeChildProcess from "node:child_process";

import { AuthOrchestrationOperateScope, AuthOrchestrationReadScope } from "@t3tools/contracts/auth";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as HttpRouter from "effect/http/HttpRouter";
import * as HttpServerRequest from "effect/http/HttpServerRequest";
import * as HttpServerResponse from "effect/http/HttpServerResponse";

import * as EnvironmentAuth from "../auth/EnvironmentAuth.ts";

const SSH_TARGET = process.env.T3OS_BATTERY_SSH_TARGET?.trim() || "t3os-1";
const SSH_ARGS = ["-o", "BatchMode=yes", "-o", "ConnectTimeout=2"] as const;

const BATTERY_SCRIPT =
  'for b in /sys/class/power_supply/BAT*; do [ -r "$b/capacity" ] || continue; printf "%s|%s\\n" "$(cat "$b/capacity")" "$(cat "$b/status")"; break; done';
const SCREEN_STATUS_SCRIPT = "sudo -n /usr/local/bin/t3os-screen status 2>/dev/null || true";
const SCREEN_TOGGLE_SCRIPT = "sudo -n /usr/local/bin/t3os-screen toggle";

interface BatterySnapshot {
  readonly label: string;
  readonly value: string;
  readonly detail: string;
  readonly tone: "ok" | "warning" | "danger" | "neutral";
  readonly actions: ReadonlyArray<{ readonly id: string; readonly label: string }>;
}

function runSsh(command: string): Promise<string> {
  return new Promise((resolve, reject) => {
    NodeChildProcess.execFile(
      "ssh",
      [...SSH_ARGS, SSH_TARGET, command],
      { timeout: 6000, encoding: "utf8" },
      (error, stdout) => {
        if (error) {
          reject(error);
          return;
        }
        resolve(stdout.trim());
      },
    );
  });
}

async function readSnapshot(): Promise<BatterySnapshot> {
  const [batteryOut, screenOut] = await Promise.all([
    runSsh(BATTERY_SCRIPT).catch(() => ""),
    runSsh(SCREEN_STATUS_SCRIPT).catch(() => ""),
  ]);
  const [rawCapacity = "", rawStatus = ""] = batteryOut.split("|");
  const capacity = Number.parseInt(rawCapacity.trim(), 10);
  const hasCapacity = Number.isFinite(capacity);
  const status = rawStatus.trim() || (batteryOut ? "Unknown" : "Offline");
  const screen = screenOut.replace(/^screen:\s*/u, "").trim() || "unknown";
  const tone: BatterySnapshot["tone"] = !hasCapacity
    ? "neutral"
    : capacity <= 20 && status === "Discharging"
      ? "danger"
      : capacity <= 40 && status === "Discharging"
        ? "warning"
        : "ok";

  return {
    label: "t3os-1 Battery",
    value: hasCapacity ? `${capacity}%` : "--",
    detail: `${status} · Screen ${screen}`,
    tone,
    actions:
      screen === "on" || screen === "off"
        ? [{ id: "screen-toggle", label: screen === "off" ? "Screen On" : "Screen Off" }]
        : [],
  };
}

const authorize = Effect.fn("extensions.authorize")(function* (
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

// The desktop window calls this endpoint with plain fetch() to its loopback server, without the
// DPoP headers its API client adds. Allow direct loopback peers (and reject anything proxied).
function isDirectLoopbackRequest(request: HttpServerRequest.HttpServerRequest): boolean {
  if (
    request.headers["x-forwarded-for"] !== undefined ||
    request.headers["forwarded"] !== undefined ||
    request.headers["cf-ray"] !== undefined
  ) {
    return false;
  }
  const source = request.source as
    | {
        readonly remoteAddress?: string | null;
        readonly socket?: { readonly remoteAddress?: string | null };
      }
    | undefined;
  const peer = source?.socket?.remoteAddress ?? source?.remoteAddress ?? "";
  return (
    peer === "::1" ||
    peer === "::ffff:127.0.0.1" ||
    peer === "::ffff:7f00:1" ||
    /^127\./u.test(peer)
  );
}

function jsonResponse(data: unknown, status = 200) {
  return HttpServerResponse.text(JSON.stringify(data), {
    status,
    contentType: "application/json",
    headers: { "Cache-Control": "no-store" },
  });
}

const layerBatteryReadRoute = HttpRouter.add(
  "GET",
  "/api/extensions/battery",
  Effect.gen(function* () {
    const request = yield* HttpServerRequest.HttpServerRequest;
    if (!isDirectLoopbackRequest(request) && !(yield* isAuthorized(AuthOrchestrationReadScope))) {
      return jsonResponse({ error: "unauthorized" }, 401);
    }
    return jsonResponse(yield* Effect.promise(() => readSnapshot()));
  }),
);

const layerBatteryActionRoute = HttpRouter.add(
  "POST",
  "/api/extensions/battery/action",
  Effect.gen(function* () {
    const request = yield* HttpServerRequest.HttpServerRequest;
    if (
      !isDirectLoopbackRequest(request) &&
      !(yield* isAuthorized(AuthOrchestrationOperateScope))
    ) {
      return jsonResponse({ error: "unauthorized" }, 401);
    }
    const body = (yield* request.json.pipe(Effect.orElseSucceed(() => ({})))) as {
      actionId?: string;
    };
    if (body.actionId !== "screen-toggle") {
      return jsonResponse({ error: "unknown_action" }, 400);
    }
    const toggled = yield* Effect.result(Effect.promise(() => runSsh(SCREEN_TOGGLE_SCRIPT)));
    if (toggled._tag === "Failure") {
      return jsonResponse({ error: "screen_toggle_failed" }, 502);
    }
    return jsonResponse(yield* Effect.promise(() => readSnapshot()));
  }),
);

export const layer = Layer.mergeAll(layerBatteryReadRoute, layerBatteryActionRoute);
