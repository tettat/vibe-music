/**
 * Lightweight zero-dependency OxTelemetry Web/PWA client for Vibe Music (`vibemusic`).
 * Reports sanitized lifecycle, feature, perf, and error events to ShanghaiGateway
 * (`https://api.tt.bupaai.cn/v1/ingest`) without blocking UI or breaking offline usage.
 */

export const OX_TELEMETRY_ENDPOINT = "https://api.tt.bupaai.cn/v1/ingest";
export const OX_APP_ID = "vibemusic";
export const OX_APP_VERSION = "0.2.0";
export const OX_VERSION_CODE = 200;
export const OX_CHANNEL = "web";

const INSTALL_ID_KEY = "vibemusic_ox_install_id";
const MAX_QUEUE_SIZE = 50;
const FLUSH_BATCH_THRESHOLD = 10;
const FLUSH_DELAY_MS = 12_000;
const MAX_BREADCRUMBS = 10;

export type OxEventType = "lifecycle" | "feature" | "perf" | "error";

export interface OxTelemetryEvent {
  eventId: string;
  clientTs: number;
  sessionId: string;
  eventType: OxEventType;
  eventName: string;
  screen?: string;
  success?: boolean;
  durationMs?: number;
  errorCode?: string;
  stack?: string[];
  breadcrumbs?: string[];
  props?: Record<string, string | number | boolean>;
}

export interface OxTelemetryEnvelope {
  appId: string;
  installId: string;
  appVersion: string;
  versionCode: number;
  channel: string;
  apiLevel: number;
  deviceModel: string;
  ramMb: number;
  events: OxTelemetryEvent[];
}

function randomHex(bytesLen: number): string {
  const bytes = new Uint8Array(bytesLen);
  if (typeof crypto !== "undefined" && typeof crypto.getRandomValues === "function") {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytesLen; i++) bytes[i] = Math.floor(Math.random() * 256);
  }
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

export function generateUuid(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID().toLowerCase();
  }
  const h = randomHex(16);
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

export function detectCoarseDeviceModel(ua = typeof navigator !== "undefined" ? navigator.userAgent : ""): string {
  const os = /iPhone|iPad|iPod/i.test(ua)
    ? "iOS"
    : /Android/i.test(ua)
      ? "Android"
      : /Mac OS X/i.test(ua)
        ? "macOS"
        : /Windows/i.test(ua)
          ? "Windows"
          : /Linux/i.test(ua)
            ? "Linux"
            : "Unknown";
  const browser = /Edg\//i.test(ua)
    ? "Edge"
    : /Chrome\//i.test(ua) && !/Chromium/i.test(ua)
      ? "Chrome"
      : /Firefox\//i.test(ua)
        ? "Firefox"
        : /Safari\//i.test(ua)
          ? "Safari"
          : "Browser";
  return `Web ${browser} ${os}`.slice(0, 48);
}

export function sanitizePropMap(
  raw?: Record<string, string | number | boolean | null | undefined>,
): Record<string, string | number | boolean> {
  if (!raw) return {};
  const out: Record<string, string | number | boolean> = {};
  let count = 0;
  for (const [k, v] of Object.entries(raw)) {
    if (count >= 16 || v === null || v === undefined) continue;
    const key = k.trim().toLowerCase().replace(/[^a-z0-9_.-]/g, "_").slice(0, 40);
    if (!/^[a-z][a-z0-9_.-]{0,39}$/.test(key)) continue;
    if (typeof v === "boolean") {
      out[key] = v;
      count++;
    } else if (typeof v === "number" && Number.isFinite(v)) {
      out[key] = Math.max(-1e9, Math.min(1e9, Math.round(v * 1000) / 1000));
      count++;
    } else if (typeof v === "string") {
      const cleaned = v
        .replace(/[\u0000-\u001f\u007f]/g, " ")
        .replace(/https?:\/\/[^\s]+/gi, "[url]")
        .trim()
        .slice(0, 64);
      if (cleaned) {
        out[key] = cleaned;
        count++;
      }
    }
  }
  return out;
}

function getOrCreateInstallId(): string {
  try {
    const existing = window.localStorage.getItem(INSTALL_ID_KEY);
    if (existing && /^[a-f0-9-]{16,64}$/i.test(existing)) {
      return existing.toLowerCase();
    }
    const created = generateUuid();
    window.localStorage.setItem(INSTALL_ID_KEY, created);
    return created;
  } catch {
    return generateUuid();
  }
}

function detectDisplayMode(): "standalone" | "browser" {
  try {
    if (
      typeof window !== "undefined" &&
      (window.matchMedia?.("(display-mode: standalone)").matches ||
        (navigator as unknown as { standalone?: boolean }).standalone === true)
    ) {
      return "standalone";
    }
  } catch {
    // ignore
  }
  return "browser";
}

function detectRamMb(): number {
  try {
    const dm = (navigator as unknown as { deviceMemory?: number }).deviceMemory;
    if (typeof dm === "number" && Number.isFinite(dm) && dm > 0) {
      return Math.min(131072, Math.round(dm * 1024));
    }
  } catch {
    // ignore
  }
  return 0;
}

class OxWebTelemetryClient {
  private initialized = false;
  private installId = "";
  private sessionId = "";
  private sessionStartMs = 0;
  private currentScreen = "editor_jianpu";
  private queue: OxTelemetryEvent[] = [];
  private breadcrumbs: string[] = [];
  private flushTimer: number | null = null;
  private flushing = false;
  private deviceModel = "Web Browser";
  private ramMb = 0;

  init(): void {
    if (this.initialized || typeof window === "undefined") return;
    this.initialized = true;
    this.installId = getOrCreateInstallId();
    this.sessionId = `w_${randomHex(8)}`;
    this.sessionStartMs = Date.now();
    this.deviceModel = detectCoarseDeviceModel();
    this.ramMb = detectRamMb();

    const displayMode = detectDisplayMode();
    this.enqueue({
      eventType: "lifecycle",
      eventName: "app_open",
      screen: this.currentScreen,
      props: {
        display_mode: displayMode,
        online: typeof navigator !== "undefined" ? navigator.onLine : true,
        viewport_w: window.innerWidth || 0,
        viewport_h: window.innerHeight || 0,
      },
    });
    this.enqueue({
      eventType: "lifecycle",
      eventName: "screen_view",
      screen: this.currentScreen,
      props: { display_mode: displayMode },
    });

    const coldMs =
      typeof performance !== "undefined" && typeof performance.now === "function"
        ? Math.max(0, Math.min(60_000, Math.round(performance.now())))
        : null;
    if (coldMs !== null) {
      this.enqueue({
        eventType: "perf",
        eventName: "perf_cold_start",
        screen: this.currentScreen,
        success: true,
        durationMs: coldMs,
        props: { display_mode: displayMode },
      });
    }

    // Flush opening batch promptly so DAU / PV appear in SmallOps right away
    window.setTimeout(() => void this.flush(false), 1200);

    window.addEventListener("error", (event) => {
      const code = event.error?.name || "WindowError";
      this.recordError(code, "window_error", {
        message: typeof event.message === "string" ? event.message.slice(0, 60) : "",
      });
    });

    window.addEventListener("unhandledrejection", (event) => {
      const reason = event.reason;
      const code =
        reason instanceof Error ? reason.name || "UnhandledRejection" : "UnhandledRejection";
      this.recordError(code, "unhandled_rejection", {
        message: reason instanceof Error ? reason.message.slice(0, 60) : String(reason).slice(0, 60),
      });
    });

    const handleBackground = () => {
      const elapsed = Math.max(0, Date.now() - this.sessionStartMs);
      this.enqueue({
        eventType: "lifecycle",
        eventName: "session_end",
        screen: this.currentScreen,
        durationMs: Math.min(86_400_000, elapsed),
        props: { display_mode: detectDisplayMode() },
      });
      void this.flush(true);
    };

    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "hidden") {
        handleBackground();
      } else if (document.visibilityState === "visible") {
        this.sessionStartMs = Date.now();
      }
    });
    window.addEventListener("pagehide", handleBackground);
    window.addEventListener("online", () => {
      if (this.queue.length > 0) void this.flush(false);
    });
  }

  track(
    eventName: string,
    props?: Record<string, string | number | boolean | null | undefined>,
  ): void {
    if (!this.initialized) return;
    const clean = eventName.trim().toLowerCase();
    if (!/^[a-z][a-z0-9_.-]{0,63}$/.test(clean)) return;
    this.addBreadcrumb(`ev:${clean}`);
    this.enqueue({
      eventType: "feature",
      eventName: clean,
      screen: this.currentScreen,
      props: sanitizePropMap(props),
    });
  }

  trackScreen(screenName: string): void {
    if (!this.initialized) return;
    const clean = screenName.trim().toLowerCase().replace(/[^a-z0-9_.-]/g, "_").slice(0, 48);
    if (!clean) return;
    const prev = this.currentScreen;
    if (prev === clean) return;
    this.currentScreen = clean;
    this.addBreadcrumb(`scr:${clean}`);
    this.enqueue({
      eventType: "lifecycle",
      eventName: "screen_view",
      screen: clean,
      props: prev ? { from_screen: prev } : undefined,
    });
  }

  recordPerf(
    opName: string,
    durationMs: number,
    success = true,
    props?: Record<string, string | number | boolean | null | undefined>,
  ): void {
    if (!this.initialized) return;
    const cleanOp = opName.trim().toLowerCase().replace(/[^a-z0-9_.-]/g, "_").slice(0, 64);
    if (!cleanOp) return;
    const clamped = Math.max(0, Math.min(86_400_000, Math.round(durationMs)));
    this.enqueue({
      eventType: "perf",
      eventName: "perf_op",
      screen: this.currentScreen,
      success,
      durationMs: clamped,
      props: sanitizePropMap({ ...props, op_name: cleanOp }),
    });
  }

  recordError(
    errorCode: string,
    stage?: string,
    props?: Record<string, string | number | boolean | null | undefined>,
  ): void {
    if (!this.initialized) return;
    const cleanCode =
      errorCode.trim().replace(/[^a-zA-Z0-9_.:-]/g, "_").slice(0, 64) || "WebError";
    this.enqueue({
      eventType: "error",
      eventName: "app_error",
      screen: this.currentScreen,
      success: false,
      errorCode: cleanCode,
      breadcrumbs: [...this.breadcrumbs],
      props: sanitizePropMap(stage ? { ...props, stage } : props),
    });
    void this.flush(false);
  }

  buildEnvelope(events: OxTelemetryEvent[]): OxTelemetryEnvelope {
    return {
      appId: OX_APP_ID,
      installId: this.installId || generateUuid(),
      appVersion: OX_APP_VERSION,
      versionCode: OX_VERSION_CODE,
      channel: OX_CHANNEL,
      apiLevel: 0,
      deviceModel: this.deviceModel,
      ramMb: this.ramMb,
      events,
    };
  }

  private addBreadcrumb(token: string): void {
    const clean = token.slice(0, 48);
    if (this.breadcrumbs.length >= MAX_BREADCRUMBS) this.breadcrumbs.shift();
    this.breadcrumbs.push(clean);
  }

  private enqueue(
    partial: Omit<OxTelemetryEvent, "eventId" | "clientTs" | "sessionId">,
  ): void {
    if (this.queue.length >= MAX_QUEUE_SIZE) {
      this.queue.shift();
    }
    this.queue.push({
      eventId: generateUuid(),
      clientTs: Date.now(),
      sessionId: this.sessionId,
      ...partial,
    });
    if (this.queue.length >= FLUSH_BATCH_THRESHOLD) {
      void this.flush(false);
    } else if (this.flushTimer === null && typeof window !== "undefined") {
      this.flushTimer = window.setTimeout(() => {
        this.flushTimer = null;
        void this.flush(false);
      }, FLUSH_DELAY_MS);
    }
  }

  async flush(useBeacon = false): Promise<void> {
    if (this.queue.length === 0) return;
    if (typeof navigator !== "undefined" && navigator.onLine === false) return;
    if (this.flushing && !useBeacon) return;

    const batch = this.queue.splice(0, MAX_QUEUE_SIZE);
    const payload = JSON.stringify(this.buildEnvelope(batch));

    if (useBeacon && typeof navigator !== "undefined" && typeof navigator.sendBeacon === "function") {
      try {
        const blob = new Blob([payload], { type: "application/json" });
        const sent = navigator.sendBeacon(OX_TELEMETRY_ENDPOINT, blob);
        if (sent) return;
      } catch {
        // fall through to keepalive fetch
      }
    }

    this.flushing = true;
    try {
      const res = await fetch(OX_TELEMETRY_ENDPOINT, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: payload,
        keepalive: useBeacon,
        mode: "cors",
      });
      if (!res.ok && res.status >= 500 && this.queue.length + batch.length <= MAX_QUEUE_SIZE) {
        this.queue.unshift(...batch);
      }
    } catch {
      // Quietly drop/keep bounded on transient offline errors so user experience is never affected
      if (this.queue.length + batch.length <= MAX_QUEUE_SIZE) {
        this.queue.unshift(...batch.slice(-20));
      }
    } finally {
      this.flushing = false;
    }
  }
}

export const oxTelemetry = new OxWebTelemetryClient();
