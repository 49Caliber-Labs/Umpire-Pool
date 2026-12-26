import fs from 'fs';
import path from 'path';

/**
 * ServerCloudWatchdog - Central 24/7 Firestore Write Watchdog & Circuit Breaker
 *
 * Hard daily ceiling: 1,500 writes/day (protects the 20,000/day Free-Tier quota with >13x safety margin).
 * Sliding velocity ceiling: 60 writes/minute (accommodates atomic rollover batches & simultaneous Sunday 10 AM kickoff autofills).
 *
 * Velocity bursts apply a non-destructive 60-second soft throttle (never permanently tripping the daily breaker!),
 * while exceeding SERVER_DAILY_WRITE_LIMIT or manual admin trip engages the hard daily circuit breaker.
 * Local server persistence (data/pool-storage.json) continues operating 100% normally under all states.
 */

export const SERVER_DAILY_WRITE_LIMIT = 1500;
export const SERVER_VELOCITY_LIMIT_PER_MINUTE = 60;

const DATA_DIR = path.join(process.cwd(), 'data');
const METER_FILE = path.join(DATA_DIR, 'cloud-write-meter.json');

export interface CloudWriteLogEntry {
  timestampIso: string;
  target: string;
  caller: string;
  count: number;
}

export interface ServerWatchdogState {
  date: string; // YYYY-MM-DD in America/Los_Angeles
  dailyCount: number;
  recentTimestamps: number[]; // Epoch ms of writes in the last 60 seconds
  isTripped: boolean;
  trippedReason: string | null;
  trippedAtIso: string | null;
  history: CloudWriteLogEntry[];
}

export function getPstDateString(): string {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/Los_Angeles',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit'
    }).format(new Date());
  } catch {
    return new Date().toISOString().slice(0, 10);
  }
}

let inMemoryState: ServerWatchdogState = loadInitialState();

function loadInitialState(): ServerWatchdogState {
  const today = getPstDateString();
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    if (fs.existsSync(METER_FILE)) {
      const raw = fs.readFileSync(METER_FILE, 'utf-8');
      const parsed = JSON.parse(raw);
      if (parsed && parsed.date === today) {
        // Auto-clear legacy velocity-induced trips so normal cloud sync resumes cleanly
        const wasLegacyVelocityTrip =
          Boolean(parsed.isTripped) &&
          typeof parsed.trippedReason === 'string' &&
          parsed.trippedReason.startsWith('Velocity brake engaged');
        return {
          ...parsed,
          isTripped: wasLegacyVelocityTrip ? false : Boolean(parsed.isTripped),
          trippedReason: wasLegacyVelocityTrip ? null : (parsed.trippedReason || null),
          trippedAtIso: wasLegacyVelocityTrip ? null : (parsed.trippedAtIso || null),
          recentTimestamps: Array.isArray(parsed.recentTimestamps)
            ? parsed.recentTimestamps.filter((t: number) => Date.now() - t < 60000)
            : []
        };
      }
    }
  } catch (err: any) {
    console.warn('[ServerWatchdog] Failed to load meter file, initializing fresh state:', err?.message);
  }

  return {
    date: today,
    dailyCount: 0,
    recentTimestamps: [],
    isTripped: false,
    trippedReason: null,
    trippedAtIso: null,
    history: []
  };
}

function persistState(): void {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    const tempFile = `${METER_FILE}.tmp.${process.pid}.${Date.now()}.${Math.random().toString(36).slice(2, 6)}`;
    fs.writeFileSync(tempFile, JSON.stringify(inMemoryState, null, 2), 'utf-8');
    try {
      fs.renameSync(tempFile, METER_FILE);
    } catch {
      fs.writeFileSync(METER_FILE, JSON.stringify(inMemoryState, null, 2), 'utf-8');
      try { fs.unlinkSync(tempFile); } catch {}
    }
  } catch (err: any) {
    console.error('[ServerWatchdog] Error writing meter file:', err?.message);
  }
}

function rolloverDayIfNeeded(): void {
  const today = getPstDateString();
  if (inMemoryState.date !== today) {
    console.log(`[ServerWatchdog] PST Day rollover from ${inMemoryState.date} to ${today}. Resetting daily write counter.`);
    inMemoryState = {
      date: today,
      dailyCount: 0,
      recentTimestamps: [],
      isTripped: false,
      trippedReason: null,
      trippedAtIso: null,
      history: []
    };
    persistState();
  }
}

/**
 * Gate check: Can the server perform a cloud write of size writeCount?
 */
export function canServerPerformCloudWrite(target: string, writeCount = 1): { allowed: boolean; reason?: string; softThrottled?: boolean } {
  rolloverDayIfNeeded();
  const now = Date.now();

  if (inMemoryState.isTripped) {
    return {
      allowed: false,
      reason: inMemoryState.trippedReason || 'Circuit breaker engaged. Daily Firestore write quota ceiling reached.'
    };
  }

  if (inMemoryState.dailyCount + writeCount > SERVER_DAILY_WRITE_LIMIT) {
    inMemoryState.isTripped = true;
    inMemoryState.trippedReason = `Daily write limit of ${SERVER_DAILY_WRITE_LIMIT} reached (${inMemoryState.dailyCount} writes executed today). Circuit breaker activated to prevent quota exhaustion.`;
    inMemoryState.trippedAtIso = new Date().toISOString();
    persistState();
    console.error(`[ServerWatchdog] CIRCUIT BREAKER TRIPPED! ${inMemoryState.trippedReason}`);
    return { allowed: false, reason: inMemoryState.trippedReason };
  }

  const recent = inMemoryState.recentTimestamps.filter(t => now - t < 60000);
  inMemoryState.recentTimestamps = recent;

  if (recent.length + writeCount > SERVER_VELOCITY_LIMIT_PER_MINUTE) {
    const reason = `Soft 60s velocity throttle: ${recent.length} + ${writeCount} exceeds ${SERVER_VELOCITY_LIMIT_PER_MINUTE} writes/min on "${target}". Deferring until sliding window clears.`;
    console.warn(`[ServerWatchdog] ${reason}`);
    return { allowed: false, softThrottled: true, reason };
  }

  return { allowed: true };
}

/**
 * Record executed writes in meter & history
 */
export function recordServerCloudWrite(target: string, caller: string, writeCount = 1): void {
  rolloverDayIfNeeded();
  const now = Date.now();
  const nowIso = new Date().toISOString();

  inMemoryState.dailyCount += writeCount;
  for (let i = 0; i < writeCount; i++) {
    inMemoryState.recentTimestamps.push(now);
  }

  inMemoryState.history.unshift({
    timestampIso: nowIso,
    target,
    caller,
    count: writeCount
  });

  if (inMemoryState.history.length > 50) {
    inMemoryState.history.length = 50;
  }

  console.log(`[ServerWatchdog] Cloud write logged: [${target}] by [${caller}] (+${writeCount} doc${writeCount > 1 ? 's' : ''}). Total today: ${inMemoryState.dailyCount}/${SERVER_DAILY_WRITE_LIMIT}`);
  persistState();
}

function rollbackReservedCloudWrite(reservedTimestamps: number[], writeCount: number): void {
  inMemoryState.dailyCount = Math.max(0, inMemoryState.dailyCount - writeCount);
  const removeSet = new Set(reservedTimestamps);
  inMemoryState.recentTimestamps = inMemoryState.recentTimestamps.filter(t => !removeSet.has(t));
  persistState();
}

/**
 * Executes a write operation guarded by the Watchdog with atomic pre-reservation
 * so concurrent async writes cannot race past the velocity or daily gates.
 */
export async function guardedServerCloudWrite<T>(
  target: string,
  caller: string,
  writeFn: () => Promise<T>,
  writeCount = 1
): Promise<{ success: boolean; result?: T; error?: string; throttled?: boolean }> {
  const check = canServerPerformCloudWrite(target, writeCount);
  if (!check.allowed) {
    console.warn(`[ServerWatchdog] Blocked write to "${target}" by "${caller}": ${check.reason}`);
    return { success: false, throttled: true, error: check.reason };
  }

  // Pre-reserve write slots synchronously before awaiting network I/O
  const baseNow = Date.now();
  const reservedStamps: number[] = [];
  inMemoryState.dailyCount += writeCount;
  for (let i = 0; i < writeCount; i++) {
    const stamp = baseNow + i * 0.001;
    reservedStamps.push(stamp);
    inMemoryState.recentTimestamps.push(stamp);
  }

  try {
    const result = await writeFn();
    inMemoryState.history.unshift({
      timestampIso: new Date().toISOString(),
      target,
      caller,
      count: writeCount
    });
    if (inMemoryState.history.length > 50) {
      inMemoryState.history.length = 50;
    }
    console.log(`[ServerWatchdog] Cloud write logged: [${target}] by [${caller}] (+${writeCount} doc${writeCount > 1 ? 's' : ''}). Total today: ${inMemoryState.dailyCount}/${SERVER_DAILY_WRITE_LIMIT}`);
    persistState();
    return { success: true, result };
  } catch (err: any) {
    rollbackReservedCloudWrite(reservedStamps, writeCount);
    console.error('[ServerWatchdog] Cloud write failed on "%s":', target, err?.message || err);
    return { success: false, error: err?.message || String(err) };
  }
}

export function getServerWatchdogStatus() {
  rolloverDayIfNeeded();
  const now = Date.now();
  const recent = (inMemoryState.recentTimestamps || []).filter(t => now - t < 60000);
  const percent = Math.min(100, Math.round((inMemoryState.dailyCount / SERVER_DAILY_WRITE_LIMIT) * 100));

  return {
    date: inMemoryState.date,
    dailyCount: inMemoryState.dailyCount,
    dailyLimit: SERVER_DAILY_WRITE_LIMIT,
    recentMinuteCount: recent.length,
    velocityLimit: SERVER_VELOCITY_LIMIT_PER_MINUTE,
    isTripped: inMemoryState.isTripped,
    trippedReason: inMemoryState.trippedReason,
    trippedAtIso: inMemoryState.trippedAtIso,
    percentUsed: percent,
    history: inMemoryState.history.slice(0, 20)
  };
}

export function resetServerWatchdogBreaker(): { success: boolean; message: string } {
  inMemoryState.dailyCount = 0;
  inMemoryState.isTripped = false;
  inMemoryState.trippedReason = null;
  inMemoryState.trippedAtIso = null;
  inMemoryState.recentTimestamps = [];
  persistState();
  console.log('[ServerWatchdog] Circuit breaker & daily write counter reset to 0 by Administrator.');
  return { success: true, message: 'Server cloud write circuit breaker and daily counter successfully reset to 0.' };
}

export function tripServerWatchdogBreaker(reason = 'Diagnostic trip initiated by Admin to verify write-freeze protection.'): { success: boolean; message: string } {
  inMemoryState.isTripped = true;
  inMemoryState.trippedReason = reason;
  inMemoryState.trippedAtIso = new Date().toISOString();
  persistState();
  console.log(`[ServerWatchdog] Circuit breaker manually tripped by Administrator: ${reason}`);
  return { success: true, message: reason };
}

export function testServerCloudWrite(
  target = 'diagnostic/ping',
  caller = 'admin_ui_test'
): { success: boolean; status: ReturnType<typeof getServerWatchdogStatus>; message?: string; throttled?: boolean } {
  const check = canServerPerformCloudWrite(target, 1);
  if (!check.allowed) {
    return {
      success: false,
      throttled: true,
      message: check.reason,
      status: getServerWatchdogStatus()
    };
  }
  recordServerCloudWrite(target, caller, 1);
  return { success: true, status: getServerWatchdogStatus() };
}
