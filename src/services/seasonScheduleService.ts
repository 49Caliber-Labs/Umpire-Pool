import fs from 'fs';
import path from 'path';
import { Game } from '../types';

export interface SeasonScheduleGame {
  espnEventId: string;
  gameNumber: number;
  week: number;
  awayTeam: string;
  homeTeam: string;
  awayAbbrev: string;
  homeAbbrev: string;
  kickoffIso: string;
  dayPt: string;
  kickoffTimePt: string;
  status: 'scheduled' | 'in_progress' | 'final' | 'delayed' | 'canceled' | 'postponed';
  isWeatherDelayed?: boolean;
  statusDetail?: string;
  isTNF: boolean;
  isSNF: boolean;
  isMNF: boolean;
}

export interface SeasonScheduleWeek {
  week: number;
  totalGames: number;
  firstKickoffIso: string;
  lastKickoffIso: string;
  lastGameDayPt: string;
  rolloverDeadlineIso: string;
  rolloverDeadlineMs: number;
  hasWednesdayGame: boolean;
  hasFridayGame: boolean;
  hasSaturdayGame: boolean;
  thursdayGameCount: number;
  mondayGameCount: number;
  games: SeasonScheduleGame[];
}

export interface SeasonScheduleFile {
  seasonYear: number;
  generatedAtIso: string;
  lastVerifiedAtIso: string;
  totalRegularSeasonGames: number;
  weeks: Record<number, SeasonScheduleWeek>;
}

export type ScheduleChangeType =
  | 'time_flex'
  | 'day_swing'
  | 'weather_delay'
  | 'postponed'
  | 'canceled'
  | 'resumed';

export interface SeasonScheduleChangeEvent {
  detectedAtIso: string;
  week: number;
  espnEventId: string;
  gameNumber?: number;
  matchup: string;
  changeType: ScheduleChangeType;
  previousKickoffIso?: string;
  newKickoffIso?: string;
  previousDayPt?: string;
  newDayPt?: string;
  previousStatus?: string;
  newStatus?: string;
  detail?: string;
}

export interface ScheduleDriftReport {
  checkedAtIso: string;
  boardWeek: number;
  calendarExpectedWeek: number;
  espnLiveWeek: number | null;
  hasWeekMismatch: boolean;
  canAcceptCloudWeek: (cloudWeek: number, nowMs?: number) => boolean;
  flexedGamesCount: number;
  postponedOrCanceledCount: number;
  warnings: string[];
}

const SCHEDULE_DIR = path.join(process.cwd(), 'data', 'schedule');
const SCHEDULE_FILE_PATH = path.join(SCHEDULE_DIR, '2026-season.json');
const BASELINE_SCHEDULE_FILE_PATH = path.join(SCHEDULE_DIR, '2026-season-baseline.json');
const SCHEDULE_CHANGE_LOG_PATH = path.join(SCHEDULE_DIR, 'schedule-change-log.json');

let cachedSchedule: SeasonScheduleFile | null = null;
let lastScheduleLoadMs = 0;

function writeJsonAtomically(targetPath: string, payload: unknown): void {
  try {
    fs.mkdirSync(path.dirname(targetPath), { recursive: true });
    const serialized = JSON.stringify(payload, null, 2);
    const tmpPath = `${targetPath}.tmp.${process.pid}.${Date.now()}.${Math.random().toString(36).slice(2, 6)}`;
    fs.writeFileSync(tmpPath, serialized, 'utf-8');
    try {
      fs.renameSync(tmpPath, targetPath);
    } catch {
      fs.writeFileSync(targetPath, serialized, 'utf-8');
      try {
        fs.unlinkSync(tmpPath);
      } catch {}
    }
  } catch (err: any) {
    console.warn(`[SeasonSchedule] Atomic write warning for ${path.basename(targetPath)}:`, err?.message || err);
  }
}

async function fetchJsonWithTimeout(url: string, timeoutMs = 8000): Promise<any | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: {
        Accept: 'application/json',
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)'
      }
    });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export function getEspnScoreboardUrlForWeek(weekNumber: number): string {
  if (weekNumber > 18) {
    const postWeek = weekNumber >= 22 ? 5 : weekNumber - 18;
    return `https://site.web.api.espn.com/apis/site/v2/sports/football/nfl/scoreboard?seasontype=3&week=${postWeek}`;
  }
  return `https://site.web.api.espn.com/apis/site/v2/sports/football/nfl/scoreboard?seasontype=2&week=${weekNumber}`;
}

export function ensureSeasonBaselineArchive(): void {
  try {
    if (fs.existsSync(SCHEDULE_FILE_PATH) && !fs.existsSync(BASELINE_SCHEDULE_FILE_PATH)) {
      fs.mkdirSync(SCHEDULE_DIR, { recursive: true });
      fs.copyFileSync(SCHEDULE_FILE_PATH, BASELINE_SCHEDULE_FILE_PATH);
      console.log('[SeasonSchedule] Preserved immutable beginning-of-season archive at data/schedule/2026-season-baseline.json');
    }
  } catch (err: any) {
    console.warn('[SeasonSchedule] Baseline archive preservation notice:', err?.message || err);
  }
}

export function loadBaselineSeasonSchedule(): SeasonScheduleFile | null {
  try {
    ensureSeasonBaselineArchive();
    if (fs.existsSync(BASELINE_SCHEDULE_FILE_PATH)) {
      return JSON.parse(fs.readFileSync(BASELINE_SCHEDULE_FILE_PATH, 'utf-8')) as SeasonScheduleFile;
    }
  } catch {}
  return null;
}

export function loadScheduleChangeLog(): SeasonScheduleChangeEvent[] {
  try {
    if (fs.existsSync(SCHEDULE_CHANGE_LOG_PATH)) {
      const parsed = JSON.parse(fs.readFileSync(SCHEDULE_CHANGE_LOG_PATH, 'utf-8'));
      if (Array.isArray(parsed)) return parsed;
      if (parsed && Array.isArray(parsed.events)) return parsed.events;
    }
  } catch {}
  return [];
}

export function recordScheduleChangeEvents(events: SeasonScheduleChangeEvent[]): void {
  if (!events || events.length === 0) return;
  try {
    const existing = loadScheduleChangeLog();
    const dedupedNew = events.filter(ev => {
      const lastSame = [...existing]
        .reverse()
        .find(x => x.week === ev.week && x.espnEventId === ev.espnEventId && x.changeType === ev.changeType);
      if (!lastSame) return true;
      return (
        lastSame.newKickoffIso !== ev.newKickoffIso ||
        lastSame.newStatus !== ev.newStatus ||
        lastSame.detail !== ev.detail
      );
    });
    if (dedupedNew.length === 0) return;
    const merged = [...existing, ...dedupedNew].slice(-1000);
    writeJsonAtomically(SCHEDULE_CHANGE_LOG_PATH, {
      updatedAtIso: new Date().toISOString(),
      count: merged.length,
      events: merged
    });
  } catch (err: any) {
    console.warn('[SeasonSchedule] Schedule change log write warning:', err?.message || err);
  }
}

export function classifyEspnEventStatus(ev: any): {
  status: 'scheduled' | 'in_progress' | 'final' | 'delayed' | 'postponed' | 'canceled';
  isWeatherDelayed: boolean;
  detail: string;
} {
  const typeObj = ev?.status?.type || {};
  const state = String(typeObj.state || '').toLowerCase();
  const name = String(typeObj.name || '').toLowerCase();
  const detail = String(typeObj.detail || typeObj.description || '');
  const detailLower = detail.toLowerCase();

  if (name.includes('cancel') || detailLower.includes('canceled') || detailLower.includes('cancelled')) {
    return { status: 'canceled', isWeatherDelayed: false, detail };
  }
  if (name.includes('postpone') || detailLower.includes('postponed')) {
    return { status: 'postponed', isWeatherDelayed: detailLower.includes('weather') || detailLower.includes('snow') || detailLower.includes('storm'), detail };
  }
  if (
    name.includes('delay') ||
    name.includes('suspend') ||
    detailLower.includes('weather delay') ||
    detailLower.includes('lightning') ||
    detailLower.includes('suspended')
  ) {
    return { status: 'delayed', isWeatherDelayed: true, detail };
  }
  if (state === 'post' || typeObj.completed === true) {
    return { status: 'final', isWeatherDelayed: false, detail };
  }
  if (state === 'in') {
    return { status: 'in_progress', isWeatherDelayed: false, detail };
  }
  return { status: 'scheduled', isWeatherDelayed: false, detail };
}

export function computeRolloverDeadlineMsFromKickoffs(kickoffIsos: string[]): number | null {
  const validMs = (kickoffIsos || [])
    .map(iso => (iso ? Date.parse(iso) : NaN))
    .filter(ms => Number.isFinite(ms));
  if (validMs.length === 0) return null;
  const lastKickoff = new Date(Math.max(...validMs));
  const ptDateParts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Los_Angeles',
    year: 'numeric',
    month: 'numeric',
    day: 'numeric'
  }).formatToParts(lastKickoff);
  const y = Number(ptDateParts.find(p => p.type === 'year')?.value);
  const m = Number(ptDateParts.find(p => p.type === 'month')?.value);
  const d = Number(ptDateParts.find(p => p.type === 'day')?.value);
  const ptHourFormatter = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Los_Angeles',
    hour: 'numeric',
    hour12: false
  });
  for (const utcOffsetHours of [7, 8]) {
    const candidate = Date.UTC(y, m - 1, d + 1, utcOffsetHours, 0, 0);
    const ptHour = parseInt(ptHourFormatter.format(new Date(candidate)), 10) % 24;
    if (ptHour === 0) return candidate;
  }
  return Date.UTC(y, m - 1, d + 1, 8, 0, 0);
}

export function loadSeasonSchedule(forceReload = false): SeasonScheduleFile | null {
  try {
    ensureSeasonBaselineArchive();
    if (!forceReload && cachedSchedule && Date.now() - lastScheduleLoadMs < 60_000) {
      return cachedSchedule;
    }
    if (!fs.existsSync(SCHEDULE_FILE_PATH)) {
      return null;
    }
    const raw = fs.readFileSync(SCHEDULE_FILE_PATH, 'utf-8');
    cachedSchedule = JSON.parse(raw) as SeasonScheduleFile;
    lastScheduleLoadMs = Date.now();
    return cachedSchedule;
  } catch (err: any) {
    console.warn('[SeasonSchedule] Could not load 2026-season.json:', err?.message || err);
    return null;
  }
}

/**
 * Determines which NFL week is active at `nowMs` according to the official season schedule.
 * Supports Regular Season (Weeks 1-18) AND Postseason through Super Bowl (Weeks 19-22).
 */
export function getCalendarExpectedWeek(nowMs: number = Date.now(), schedule?: SeasonScheduleFile | null): number {
  const sched = schedule ?? loadSeasonSchedule();
  if (!sched || !sched.weeks) return 14;
  const weekNums = Object.keys(sched.weeks).map(Number).filter(n => !isNaN(n)).sort((a, b) => a - b);
  for (const w of weekNums) {
    const wk = sched.weeks[w];
    if (wk && typeof wk.rolloverDeadlineMs === 'number' && nowMs < wk.rolloverDeadlineMs) {
      return w;
    }
  }
  const maxStoredWeek = weekNums[weekNums.length - 1] || 18;
  const maxDeadlineMs = sched.weeks[maxStoredWeek]?.rolloverDeadlineMs;
  if (maxStoredWeek === 18 && typeof maxDeadlineMs === 'number' && nowMs >= maxDeadlineMs) {
    const weeksPastRegularSeason = Math.floor((nowMs - maxDeadlineMs) / (7 * 24 * 60 * 60 * 1000)) + 1;
    // Week 19 = Wild Card, Week 20 = Divisional, Week 21 = Conf Champ, Week 22 = Super Bowl (absorbs bye week)
    return Math.min(22, 18 + Math.min(4, weeksPastRegularSeason));
  }
  return maxStoredWeek;
}

export function isWeekTransitionPermittedByCalendar(
  currentWeek: number,
  candidateWeek: number,
  nowMs: number = Date.now(),
  schedule?: SeasonScheduleFile | null
): { allowed: boolean; reason?: string; expectedWeek: number } {
  const sched = schedule ?? loadSeasonSchedule();
  const expectedWeek = getCalendarExpectedWeek(nowMs, sched);
  if (candidateWeek <= currentWeek) {
    return { allowed: true, expectedWeek };
  }
  if (!sched || !sched.weeks) {
    return { allowed: candidateWeek <= expectedWeek, expectedWeek };
  }
  const prevWeekEntry = sched.weeks[candidateWeek - 1];
  if (prevWeekEntry && nowMs < prevWeekEntry.rolloverDeadlineMs) {
    return {
      allowed: false,
      expectedWeek,
      reason: `Blocked premature jump to Week ${candidateWeek}: Week ${candidateWeek - 1} rollover deadline (${prevWeekEntry.rolloverDeadlineIso}) has not passed yet (calendar active week is Week ${expectedWeek}).`
    };
  }
  if (!prevWeekEntry && candidateWeek > expectedWeek) {
    return {
      allowed: false,
      expectedWeek,
      reason: `Blocked premature postseason jump to Week ${candidateWeek} before expected Week ${expectedWeek}.`
    };
  }
  return { allowed: true, expectedWeek };
}

/**
 * Propagates live ESPN flex time changes, day swings, weather delays, postponements,
 * and cancellations directly onto `boardGames` IN-PLACE without changing `gameNumber` slots
 * (so already-submitted contender picks remain anchored to their exact matchup!).
 */
export function applyEspnScheduleChangesToBoard(
  boardGames: Game[],
  events: any[]
): {
  updatedGames: Game[];
  changedCount: number;
  changeEvents: SeasonScheduleChangeEvent[];
} {
  if (!Array.isArray(boardGames) || boardGames.length === 0 || !Array.isArray(events) || events.length === 0) {
    return { updatedGames: boardGames, changedCount: 0, changeEvents: [] };
  }

  let changedCount = 0;
  const changeEvents: SeasonScheduleChangeEvent[] = [];
  const detectedAtIso = new Date().toISOString();

  const updated = boardGames.map(game => {
    const matched = events.find(ev => {
      if (game.espnEventId && String(ev.id) === String(game.espnEventId)) return true;
      const comp = ev?.competitions?.[0];
      if (!comp) return false;
      const away = comp.competitors?.find((c: any) => c.homeAway === 'away');
      const home = comp.competitors?.find((c: any) => c.homeAway === 'home');
      if (!away || !home) return false;
      const awayDisp = String(away.team?.displayName || away.team?.name || '').toLowerCase();
      const homeDisp = String(home.team?.displayName || home.team?.name || '').toLowerCase();
      const gAway = game.awayTeam.toLowerCase();
      const gHome = game.homeTeam.toLowerCase();
      return (gAway === awayDisp || gAway.includes(awayDisp) || awayDisp.includes(gAway)) &&
             (gHome === homeDisp || gHome.includes(homeDisp) || homeDisp.includes(gHome));
    });

    if (!matched) return game;

    const evId = String(matched.id || game.espnEventId || '');
    const classified = classifyEspnEventStatus(matched);
    const parsedDate = matched.date ? new Date(matched.date) : null;
    const newIso = parsedDate && !isNaN(parsedDate.getTime()) ? parsedDate.toISOString() : game.kickoffIso;
    const prevMs = game.kickoffIso ? Date.parse(game.kickoffIso) : NaN;
    const newMs = newIso ? Date.parse(newIso) : NaN;
    const timeChanged = Number.isFinite(prevMs) && Number.isFinite(newMs) && Math.abs(prevMs - newMs) >= 60_000;

    let nextDay = game.day;
    let nextKickoffTime = game.kickoffTime;
    if (parsedDate && !isNaN(parsedDate.getTime()) && (timeChanged || !game.day || !game.kickoffTime)) {
      nextDay = parsedDate.toLocaleDateString('en-US', { weekday: 'short', timeZone: 'America/Los_Angeles' });
      nextKickoffTime = parsedDate.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZone: 'America/Los_Angeles' });
    }

    let nextStatus = game.status;
    if (classified.status === 'canceled' || classified.status === 'postponed' || classified.status === 'delayed') {
      nextStatus = classified.status;
    } else if (
      (game.status === 'delayed' || game.status === 'postponed') &&
      (classified.status === 'scheduled' || classified.status === 'in_progress' || classified.status === 'final')
    ) {
      nextStatus = classified.status;
    }

    const matchup = `${game.awayTeam} @ ${game.homeTeam}`;
    const week = game.week || 14;

    if (timeChanged) {
      const daySwung = game.day && nextDay && game.day !== nextDay;
      changeEvents.push({
        detectedAtIso,
        week,
        espnEventId: evId,
        gameNumber: game.gameNumber,
        matchup,
        changeType: daySwung ? 'day_swing' : 'time_flex',
        previousKickoffIso: game.kickoffIso,
        newKickoffIso: newIso,
        previousDayPt: game.day,
        newDayPt: nextDay,
        previousStatus: game.status,
        newStatus: nextStatus,
        detail: `Kickoff moved from ${game.day} ${game.kickoffTime} to ${nextDay} ${nextKickoffTime} PT`
      });
    }

    if (nextStatus !== game.status) {
      if (nextStatus === 'canceled' || nextStatus === 'postponed' || nextStatus === 'delayed') {
        changeEvents.push({
          detectedAtIso,
          week,
          espnEventId: evId,
          gameNumber: game.gameNumber,
          matchup,
          changeType: nextStatus === 'delayed' ? 'weather_delay' : nextStatus,
          previousKickoffIso: game.kickoffIso,
          newKickoffIso: newIso,
          previousStatus: game.status,
          newStatus: nextStatus,
          detail: classified.detail || `Game status changed to ${nextStatus}`
        });
      } else if (game.status === 'delayed' || game.status === 'postponed') {
        changeEvents.push({
          detectedAtIso,
          week,
          espnEventId: evId,
          gameNumber: game.gameNumber,
          matchup,
          changeType: 'resumed',
          previousKickoffIso: game.kickoffIso,
          newKickoffIso: newIso,
          previousStatus: game.status,
          newStatus: nextStatus,
          detail: classified.detail || `Game resumed (${nextStatus})`
        });
      }
    }

    const hasDiff =
      timeChanged ||
      nextStatus !== game.status ||
      Boolean(game.isWeatherDelayed) !== classified.isWeatherDelayed ||
      (!game.espnEventId && Boolean(evId));

    if (!hasDiff) return game;
    changedCount++;

    return {
      ...game,
      ...(evId ? { espnEventId: evId } : {}),
      kickoffIso: newIso,
      day: nextDay,
      kickoffTime: nextKickoffTime,
      status: nextStatus,
      isWeatherDelayed: classified.isWeatherDelayed,
      ...(classified.detail ? { statusDetail: classified.detail } : {}),
      lastUpdated: detectedAtIso
    };
  });

  // Re-evaluate dynamic MNF / finale flag on the latest playable game if a Monday game was canceled or a Sunday game was pushed to Tuesday
  if (changedCount > 0) {
    const playable = updated.filter(g => g.status !== 'canceled' && g.status !== 'postponed');
    if (playable.length > 0) {
      let latestPlayable = playable[0];
      let latestMs = latestPlayable.kickoffIso ? Date.parse(latestPlayable.kickoffIso) : -Infinity;
      for (const g of playable) {
        const ms = g.kickoffIso ? Date.parse(g.kickoffIso) : -Infinity;
        if (ms >= latestMs) {
          latestMs = ms;
          latestPlayable = g;
        }
      }
      const anyExplicitMnfPlayable = playable.some(g => g.isMNF);
      if (!anyExplicitMnfPlayable && latestPlayable) {
        for (const g of updated) {
          if (g.gameNumber === latestPlayable.gameNumber) {
            g.isMNF = true;
          } else if (g.status === 'canceled' || g.status === 'postponed') {
            g.isMNF = false;
          }
        }
      }
    }
  }

  return { updatedGames: updated, changedCount, changeEvents };
}

/**
 * Queries ESPN's scoreboard endpoints to verify live NFL week, detect flexed kickoff times,
 * weather delays, postponements, or cancellations, persist changes to `2026-season.json`
 * and `schedule-change-log.json`, and return an actionable drift report.
 */
export async function verifyLiveScheduleAndDetectDrift(
  boardGames: Game[],
  nowMs: number = Date.now()
): Promise<{
  boardWeek: number;
  calendarExpectedWeek: number;
  espnLiveWeek: number | null;
  hasDrift: boolean;
  driftWarning: string | null;
  flexUpdatedCount: number;
  canceledOrPostponedGames: string[];
  updatedBoardGames?: Game[];
  boardChangedCount?: number;
}> {
  ensureSeasonBaselineArchive();
  const sched = loadSeasonSchedule();
  const boardWeek = boardGames?.[0]?.week || getCalendarExpectedWeek(nowMs, sched);
  const calendarExpectedWeek = getCalendarExpectedWeek(nowMs, sched);
  let espnLiveWeek: number | null = null;
  let flexUpdatedCount = 0;
  const canceledOrPostponedGames: string[] = [];
  const loggedChanges: SeasonScheduleChangeEvent[] = [];
  let updatedBoardGames: Game[] | undefined = undefined;
  let boardChangedCount = 0;

  const defaultData = await fetchJsonWithTimeout('https://site.web.api.espn.com/apis/site/v2/sports/football/nfl/scoreboard');
  if (defaultData && typeof defaultData?.week?.number === 'number') {
    const seasonType = Number(defaultData?.season?.type || 2);
    const rawWk = defaultData.week.number;
    espnLiveWeek = seasonType === 3 ? (rawWk >= 5 ? 22 : 18 + rawWk) : rawWk;
  }

  const wkData = await fetchJsonWithTimeout(getEspnScoreboardUrlForWeek(boardWeek));
  if (wkData && Array.isArray(wkData.events)) {
    const events: any[] = wkData.events;

    // 1. Propagate onto boardGames in-place
    const boardPatch = applyEspnScheduleChangesToBoard(boardGames, events);
    if (boardPatch.changedCount > 0) {
      updatedBoardGames = boardPatch.updatedGames;
      boardChangedCount = boardPatch.changedCount;
      loggedChanges.push(...boardPatch.changeEvents);
    }

    // 2. Sync stored SeasonScheduleWeek if within stored schedule
    const safeWeekKey = Number.isInteger(boardWeek) && boardWeek >= 1 && boardWeek <= 25 ? String(boardWeek) : null;
    const storedWeek =
      safeWeekKey && sched?.weeks && Object.prototype.hasOwnProperty.call(sched.weeks, safeWeekKey)
        ? sched.weeks[Number(safeWeekKey)]
        : undefined;
    if (sched && storedWeek) {
      let scheduleDirty = false;
      const detectedAtIso = new Date().toISOString();

      for (const ev of events) {
        const evId = String(ev.id);
        const storedGame = storedWeek.games.find(g => g.espnEventId === evId);
        const parsedDate = ev.date ? new Date(ev.date) : null;
        const newIso = parsedDate && !isNaN(parsedDate.getTime()) ? parsedDate.toISOString() : undefined;
        const classified = classifyEspnEventStatus(ev);
        const comp = ev.competitions?.[0];
        const away = comp?.competitors?.find((c: any) => c.homeAway === 'away')?.team?.displayName || 'Away';
        const home = comp?.competitors?.find((c: any) => c.homeAway === 'home')?.team?.displayName || 'Home';
        const matchup = `${away} @ ${home}`;

        if (classified.status === 'canceled' || classified.status === 'postponed' || classified.status === 'delayed') {
          canceledOrPostponedGames.push(`${matchup} (${classified.detail || classified.status})`);
        }

        if (storedGame) {
          const prevMs = storedGame.kickoffIso ? Date.parse(storedGame.kickoffIso) : NaN;
          const newMs = newIso ? Date.parse(newIso) : NaN;
          const timeChanged = Boolean(newIso && Number.isFinite(prevMs) && Number.isFinite(newMs) && Math.abs(prevMs - newMs) >= 60_000);

          if (timeChanged && newIso) {
            const prevIso = storedGame.kickoffIso;
            const prevDay = storedGame.dayPt;
            const d = new Date(newIso);
            const newDay = d.toLocaleDateString('en-US', { weekday: 'short', timeZone: 'America/Los_Angeles' });
            const newTime = d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZone: 'America/Los_Angeles' });
            storedGame.kickoffIso = newIso;
            storedGame.dayPt = newDay;
            storedGame.kickoffTimePt = newTime;
            flexUpdatedCount++;
            scheduleDirty = true;
            loggedChanges.push({
              detectedAtIso,
              week: boardWeek,
              espnEventId: evId,
              gameNumber: storedGame.gameNumber,
              matchup,
              changeType: prevDay !== newDay ? 'day_swing' : 'time_flex',
              previousKickoffIso: prevIso,
              newKickoffIso: newIso,
              previousDayPt: prevDay,
              newDayPt: newDay,
              detail: `Schedule archive updated: ${prevDay} -> ${newDay} ${newTime} PT`
            });
          }

          if (storedGame.status !== classified.status) {
            const prevStatus = storedGame.status;
            storedGame.status = classified.status;
            storedGame.isWeatherDelayed = classified.isWeatherDelayed;
            if (classified.detail) storedGame.statusDetail = classified.detail;
            scheduleDirty = true;
            if (classified.status === 'canceled' || classified.status === 'postponed' || classified.status === 'delayed') {
              loggedChanges.push({
                detectedAtIso,
                week: boardWeek,
                espnEventId: evId,
                gameNumber: storedGame.gameNumber,
                matchup,
                changeType: classified.status === 'delayed' ? 'weather_delay' : classified.status,
                previousStatus: prevStatus,
                newStatus: classified.status,
                detail: classified.detail || `Status updated to ${classified.status}`
              });
            }
          }
        }
      }

      if (scheduleDirty) {
        const activeGames = storedWeek.games.filter(g => g.status !== 'canceled' && g.status !== 'postponed');
        const activeKickoffs = activeGames.map(g => g.kickoffIso);
        const sortedActive = [...activeGames].sort((a, b) => Date.parse(a.kickoffIso) - Date.parse(b.kickoffIso));
        if (sortedActive.length > 0) {
          storedWeek.firstKickoffIso = sortedActive[0].kickoffIso;
          storedWeek.lastKickoffIso = sortedActive[sortedActive.length - 1].kickoffIso;
          storedWeek.lastGameDayPt = sortedActive[sortedActive.length - 1].dayPt;
        }
        storedWeek.hasWednesdayGame = activeGames.some(g => g.dayPt === 'Wed');
        storedWeek.hasFridayGame = activeGames.some(g => g.dayPt === 'Fri');
        storedWeek.hasSaturdayGame = activeGames.some(g => g.dayPt === 'Sat');
        storedWeek.thursdayGameCount = activeGames.filter(g => g.dayPt === 'Thu').length;
        storedWeek.mondayGameCount = activeGames.filter(g => g.dayPt === 'Mon').length;

        const newDeadline = computeRolloverDeadlineMsFromKickoffs(activeKickoffs);
        if (newDeadline !== null) {
          storedWeek.rolloverDeadlineMs = newDeadline;
          storedWeek.rolloverDeadlineIso = new Date(newDeadline).toISOString();
        }
        sched.lastVerifiedAtIso = detectedAtIso;
        writeJsonAtomically(SCHEDULE_FILE_PATH, sched);
        cachedSchedule = sched;
        lastScheduleLoadMs = Date.now();
      }
    } else {
      for (const ev of events) {
        const classified = classifyEspnEventStatus(ev);
        if (classified.status === 'canceled' || classified.status === 'postponed' || classified.status === 'delayed') {
          const comp = ev.competitions?.[0];
          const away = comp?.competitors?.find((c: any) => c.homeAway === 'away')?.team?.displayName || 'Away';
          const home = comp?.competitors?.find((c: any) => c.homeAway === 'home')?.team?.displayName || 'Home';
          canceledOrPostponedGames.push(`${away} @ ${home} (${classified.detail || classified.status})`);
        }
      }
    }
  }

  if (loggedChanges.length > 0) {
    recordScheduleChangeEvents(loggedChanges);
  }

  const warnings: string[] = [];
  if (boardWeek !== calendarExpectedWeek) {
    warnings.push(
      `Schedule Drift Detected: Pool board is on Week ${boardWeek}, but the 2026 NFL Season Schedule expects Week ${calendarExpectedWeek}.`
    );
  }
  if (espnLiveWeek !== null && boardWeek !== espnLiveWeek && boardWeek !== calendarExpectedWeek) {
    warnings.push(
      `ESPN Live Feed Mismatch: Pool board is on Week ${boardWeek}, while ESPN's live NFL scoreboard is on Week ${espnLiveWeek}.`
    );
  }
  if (canceledOrPostponedGames.length > 0) {
    warnings.push(`NFL Delay/Postponement/Cancellation Notice: ${canceledOrPostponedGames.join('; ')}`);
  }

  return {
    boardWeek,
    calendarExpectedWeek,
    espnLiveWeek,
    hasDrift: warnings.length > 0,
    driftWarning: warnings.length > 0 ? warnings.join(' ') : null,
    flexUpdatedCount,
    canceledOrPostponedGames,
    ...(updatedBoardGames ? { updatedBoardGames, boardChangedCount } : {})
  };
}
