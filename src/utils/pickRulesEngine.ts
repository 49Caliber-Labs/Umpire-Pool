import { Game, PlayerPickData } from '../types';

export type PickActor = 'admin' | 'contender' | 'elvis' | 'vegas_autofill';

export const PICK_ACTOR_PRIORITY: Record<PickActor, number> = {
  admin: 4,
  contender: 3,
  elvis: 2,
  vegas_autofill: 1,
};

export type MissedPickPolicy =
  | 'vegas_autofill_human_priority'
  | 'vegas_autofill_equal_standing'
  | 'no_autofill_zero';

export const PRE_KICKOFF_AUTOFILL_LEAD_MS = 5 * 60 * 1000;
export const AUTOFILL_GRACE_MS = PRE_KICKOFF_AUTOFILL_LEAD_MS;
export const DEFAULT_MNF_TIEBREAKER = 45;

export interface CertifiedPickEntry {
  pickedTeam: string;
  certifiedAtKickoff: string;
  adminOverriddenAt?: string;
  actor: PickActor;
  isVegasDefault: boolean;
  isCorrect: boolean | null;
}

const NFL_TEAM_ABBREV_CANONICAL: Record<string, string> = {
  ari: 'arizona cardinals',
  arz: 'arizona cardinals',
  atl: 'atlanta falcons',
  bal: 'baltimore ravens',
  buf: 'buffalo bills',
  car: 'carolina panthers',
  chi: 'chicago bears',
  cin: 'cincinnati bengals',
  cle: 'cleveland browns',
  dal: 'dallas cowboys',
  den: 'denver broncos',
  det: 'detroit lions',
  gb: 'green bay packers',
  gnb: 'green bay packers',
  hou: 'houston texans',
  ind: 'indianapolis colts',
  jax: 'jacksonville jaguars',
  jac: 'jacksonville jaguars',
  kc: 'kansas city chiefs',
  kan: 'kansas city chiefs',
  lv: 'las vegas raiders',
  lvr: 'las vegas raiders',
  oak: 'las vegas raiders',
  lac: 'los angeles chargers',
  'la chargers': 'los angeles chargers',
  sd: 'los angeles chargers',
  lar: 'los angeles rams',
  la: 'los angeles rams',
  'la rams': 'los angeles rams',
  mia: 'miami dolphins',
  min: 'minnesota vikings',
  ne: 'new england patriots',
  nep: 'new england patriots',
  nwe: 'new england patriots',
  no: 'new orleans saints',
  nor: 'new orleans saints',
  nyg: 'new york giants',
  'ny giants': 'new york giants',
  nyj: 'new york jets',
  'ny jets': 'new york jets',
  phi: 'philadelphia eagles',
  pit: 'pittsburgh steelers',
  sf: 'san francisco 49ers',
  sfo: 'san francisco 49ers',
  niners: 'san francisco 49ers',
  sea: 'seattle seahawks',
  tb: 'tampa bay buccaneers',
  tam: 'tampa bay buccaneers',
  ten: 'tennessee titans',
  wsh: 'washington commanders',
  was: 'washington commanders',
};

export function normalizeTeamPickForGame(
  game: Pick<Game, 'awayTeam' | 'homeTeam'>,
  rawTeam?: string | null
): string | null {
  if (typeof rawTeam !== 'string') return null;
  const trimmed = rawTeam.trim();
  if (!trimmed) return null;

  const pickedLower = trimmed.toLowerCase();
  const resolvedCandidate = NFL_TEAM_ABBREV_CANONICAL[pickedLower] || pickedLower;
  const awayLower = (game.awayTeam || '').trim().toLowerCase();
  const homeLower = (game.homeTeam || '').trim().toLowerCase();
  const awayCanonical = NFL_TEAM_ABBREV_CANONICAL[awayLower] || awayLower;
  const homeCanonical = NFL_TEAM_ABBREV_CANONICAL[homeLower] || homeLower;

  if (awayLower && (pickedLower === awayLower || resolvedCandidate === awayCanonical)) return game.awayTeam;
  if (homeLower && (pickedLower === homeLower || resolvedCandidate === homeCanonical)) return game.homeTeam;

  const matchesAway = Boolean(
    awayCanonical && (awayCanonical.includes(resolvedCandidate) || resolvedCandidate.includes(awayCanonical))
  );
  const matchesHome = Boolean(
    homeCanonical && (homeCanonical.includes(resolvedCandidate) || resolvedCandidate.includes(homeCanonical))
  );

  if (matchesAway && !matchesHome) return game.awayTeam;
  if (matchesHome && !matchesAway) return game.homeTeam;
  return null;
}

export function resolveGameFavorite(
  game: Pick<Game, 'awayTeam' | 'homeTeam' | 'favorite' | 'spread'>
): string {
  // 1. Authoritative live spread check first: handles mid-week line flips and +/- signs accurately
  if (typeof game.spread === 'string' && game.spread.trim()) {
    const spreadTokens = game.spread.trim().split(/\s+/);
    const numToken = spreadTokens.length >= 2 ? spreadTokens[spreadTokens.length - 1] : '';
    const isSignedNum = /^[+-]?\d+(?:\.\d+)?$/.test(numToken);
    if (isSignedNum) {
      const prefixRaw = spreadTokens.slice(0, -1).join(' ').trim();
      const lineVal = parseFloat(numToken);
      const prefixTeam =
        normalizeTeamPickForGame(game, prefixRaw) ||
        normalizeTeamPickForGame(game, spreadTokens[0] || '');

      if (prefixTeam && !isNaN(lineVal)) {
        if (lineVal < 0) {
          return prefixTeam;
        }
        if (lineVal > 0 && numToken.startsWith('+')) {
          return prefixTeam === game.awayTeam ? game.homeTeam : game.awayTeam;
        }
      }
    }
  }

  // 2. Explicit favorite field (covers EVEN / PK spreads or pre-populated favorites)
  const fromFavorite = normalizeTeamPickForGame(game, game.favorite);
  if (fromFavorite) return fromFavorite;

  // 3. Unsigned spread team prefix fallback
  if (typeof game.spread === 'string' && game.spread.trim()) {
    const fallbackTokens = game.spread.trim().split(/\s+/);
    if (fallbackTokens.length > 1 && /^[+-]?\d+(?:\.\d+)?$/.test(fallbackTokens[fallbackTokens.length - 1])) {
      fallbackTokens.pop();
    }
    const cleanedSpreadTeam = fallbackTokens.join(' ');
    const fromFullSpreadPrefix = normalizeTeamPickForGame(game, cleanedSpreadTeam);
    if (fromFullSpreadPrefix) return fromFullSpreadPrefix;

    const firstToken = game.spread.trim().split(/\s+/)[0] || '';
    const fromToken = normalizeTeamPickForGame(game, firstToken);
    if (fromToken) return fromToken;
  }

  return game.homeTeam;
}

export function isGameNonPlayable(game: Pick<Game, 'status'>): boolean {
  return game.status === 'canceled' || game.status === 'postponed';
}

export function resolveDefaultMnfTiebreaker(games: Game[]): number {
  const playable = games.filter(g => !isGameNonPlayable(g));
  const pool = playable.length > 0 ? playable : games;
  const mnfCandidates = pool.filter(g => g.isMNF);
  const mnfGame =
    (mnfCandidates.length > 0 ? mnfCandidates[mnfCandidates.length - 1] : undefined) ||
    [...pool].reverse().find(g => typeof g.day === 'string' && g.day.toLowerCase().includes('mon')) ||
    pool[pool.length - 1];

  if (mnfGame && typeof mnfGame.overUnder === 'number' && mnfGame.overUnder > 0) {
    return Math.round(mnfGame.overUnder);
  }
  return DEFAULT_MNF_TIEBREAKER;
}

export function buildElvisPickSheet(games: Game[], nowIso?: string): PlayerPickData {
  const picks: Record<number, string> = {};
  for (const g of games) {
    if (isGameNonPlayable(g)) continue;
    picks[g.gameNumber] = resolveGameFavorite(g);
  }
  const activeWeek =
    games.find(g => typeof g.week === 'number' && g.week > 0)?.week ||
    games[0]?.week ||
    6;

  return {
    contenderName: 'Elvis',
    picks,
    tiebreaker: resolveDefaultMnfTiebreaker(games),
    submittedAt: nowIso || new Date().toISOString(),
    week: activeWeek,
  };
}

export function isGameLockedAtTime(
  game: Pick<Game, 'status' | 'kickoffIso'>,
  nowMs: number = Date.now()
): boolean {
  if (
    game.status === 'final' ||
    game.status === 'in_progress' ||
    game.status === 'canceled' ||
    game.status === 'postponed'
  ) {
    return true;
  }
  if (game.kickoffIso) {
    const kickoffMs = new Date(game.kickoffIso).getTime();
    if (!isNaN(kickoffMs) && nowMs >= kickoffMs) {
      return true;
    }
  }
  return false;
}

/**
 * Evaluates whether a game has entered the T-5m pre-kickoff autofill window
 * (5 minutes prior to scheduled kickoffIso, or already live/final) AND passes
 * the cloud-sync verification gate.
 */
export function isGameEligibleForAutofill(
  game: Pick<Game, 'status' | 'kickoffIso'>,
  options: {
    nowMs?: number;
    lastCloudSyncMs: number | null;
    cloudRequired: boolean;
    missedPickPolicy?: MissedPickPolicy;
    leadMs?: number;
  }
): boolean {
  if (options.missedPickPolicy === 'no_autofill_zero') {
    return false;
  }
  if (isGameNonPlayable(game)) {
    return false;
  }

  const nowMs = options.nowMs ?? Date.now();
  const leadMs = options.leadMs ?? PRE_KICKOFF_AUTOFILL_LEAD_MS;
  const kickoffMs = game.kickoffIso ? new Date(game.kickoffIso).getTime() : NaN;
  const triggerMs = !isNaN(kickoffMs) ? kickoffMs - leadMs : NaN;

  const inAutofillWindow =
    game.status === 'final' ||
    game.status === 'in_progress' ||
    (!isNaN(triggerMs) && nowMs >= triggerMs);

  if (!inAutofillWindow) {
    return false;
  }

  if (options.cloudRequired) {
    if (options.lastCloudSyncMs === null) {
      return false;
    }
    if (!isNaN(triggerMs) && options.lastCloudSyncMs < triggerMs) {
      return false;
    }
  }

  return true;
}

export function shouldIncomingSlotWin(
  existing: { team?: string; actor?: PickActor } | null | undefined,
  incoming: { team: string; actor: PickActor; submittedAt?: string },
  game?: Pick<Game, 'status' | 'kickoffIso'>
): boolean {
  const incomingTeam = typeof incoming.team === 'string' ? incoming.team.trim() : '';
  if (!incomingTeam) return false;

  const existingTeam = typeof existing?.team === 'string' ? existing.team.trim() : '';

  // HARD INVARIANT: vegas_autofill NEVER overwrites an existing pick.
  if (incoming.actor === 'vegas_autofill') {
    return existingTeam.length === 0;
  }

  if (incoming.actor === 'admin') {
    return true;
  }

  if (existingTeam.length === 0) {
    return true;
  }

  const existingActor: PickActor = existing?.actor || 'contender';

  if (existingActor === 'admin') {
    return false;
  }

  if (incoming.actor === 'elvis') {
    return existingActor === 'vegas_autofill' || existingActor === 'elvis';
  }

  // incoming.actor === 'contender'
  if (existingActor === 'vegas_autofill') {
    if (!game) {
      return true;
    }
    if (game.kickoffIso && incoming.submittedAt) {
      const kickoffMs = new Date(game.kickoffIso).getTime();
      const submittedMs = new Date(incoming.submittedAt).getTime();
      if (!isNaN(kickoffMs) && !isNaN(submittedMs)) {
        return submittedMs <= kickoffMs + 60_000;
      }
    }
    return !isGameLockedAtTime(game);
  }

  if (existingActor === 'elvis') {
    return false;
  }

  // contender updating an existing contender pick: allowed only before game locks
  return !game || !isGameLockedAtTime(game);
}

export function applyBlankOnlyFavorites(
  existingPicks: Record<number, string>,
  games: Game[],
  options: { allowLockedGames: boolean; nowMs?: number }
): { picks: Record<number, string>; filledCount: number } {
  const nowMs = options.nowMs ?? Date.now();
  const nextPicks: Record<number, string> = { ...existingPicks };
  let filledCount = 0;

  for (const g of games) {
    const current = nextPicks[g.gameNumber];
    if (typeof current === 'string' && current.trim().length > 0) {
      continue;
    }
    if (!options.allowLockedGames && isGameLockedAtTime(g, nowMs)) {
      continue;
    }
    nextPicks[g.gameNumber] = resolveGameFavorite(g);
    filledCount += 1;
  }

  return { picks: nextPicks, filledCount };
}

export function sanitizeClientSubmissionPicks(
  existingPicks: Record<number, string>,
  incomingPicks: Record<number, string>,
  games: Game[],
  options: { adminOverride: boolean; allowClearUnlocked?: boolean; nowMs?: number }
): Record<number, string> {
  const nowMs = options.nowMs ?? Date.now();
  const gameMap = new Map<number, Game>();
  for (const g of games) {
    gameMap.set(g.gameNumber, g);
  }

  if (games.length === 0) {
    return options.allowClearUnlocked ? { ...incomingPicks } : { ...existingPicks, ...incomingPicks };
  }

  const result: Record<number, string> = {};

  for (const g of games) {
    const gNum = g.gameNumber;
    const rawExisting = existingPicks[gNum];
    const normExisting = normalizeTeamPickForGame(g, rawExisting);
    const rawIncoming = incomingPicks[gNum];
    const normIncoming = normalizeTeamPickForGame(g, rawIncoming);
    const locked = !options.adminOverride && isGameLockedAtTime(g, nowMs);

    if (locked) {
      if (normExisting) {
        result[gNum] = normExisting;
      } else if (typeof rawExisting === 'string' && rawExisting.trim()) {
        result[gNum] = rawExisting.trim();
      }
      continue;
    }

    if (normIncoming) {
      result[gNum] = normIncoming;
    } else if (!options.allowClearUnlocked && normExisting) {
      result[gNum] = normExisting;
    }
  }

  return result;
}

export interface MergeWeekPicksParams {
  weekNumber: number;
  games: Game[];
  livePicks?: Record<string, PlayerPickData>;
  archivedPicks?: Record<string, PlayerPickData>;
  cloudPicks?: Record<string, PlayerPickData>;
  ledgerGames?: Record<number, { certifiedPicks?: Record<string, CertifiedPickEntry> }>;
}

export function mergeAuthoritativeWeekPicks(
  params: MergeWeekPicksParams
): Record<string, PlayerPickData> {
  const { weekNumber, games, livePicks = {}, archivedPicks = {}, cloudPicks = {}, ledgerGames = {} } = params;

  const gameMap = new Map<number, Game>();
  for (const g of games) {
    gameMap.set(g.gameNumber, g);
  }

  const allContenders = new Set<string>();
  for (const name of Object.keys(livePicks)) allContenders.add(name);
  for (const name of Object.keys(archivedPicks)) allContenders.add(name);
  for (const name of Object.keys(cloudPicks)) allContenders.add(name);
  for (const gCert of Object.values(ledgerGames)) {
    if (gCert?.certifiedPicks) {
      for (const name of Object.keys(gCert.certifiedPicks)) {
        allContenders.add(name);
      }
    }
  }

  const resolved: Record<string, PlayerPickData> = {};

  for (const name of allContenders) {
    const live = livePicks[name]?.week === weekNumber ? livePicks[name] : undefined;
    const arch = archivedPicks[name];
    const cloud = cloudPicks[name]?.week === weekNumber ? cloudPicks[name] : undefined;

    const slotWinners: Record<number, { team: string; actor: PickActor }> = {};

    const considerCandidate = (
      gNum: number,
      rawTeam: string | undefined | null,
      actor: PickActor,
      submittedAt?: string
    ) => {
      const game = gameMap.get(gNum);
      if (games.length > 0 && !game) return;
      const normTeam = game ? normalizeTeamPickForGame(game, rawTeam) : (typeof rawTeam === 'string' ? rawTeam.trim() : null);
      if (!normTeam) return;

      const current = slotWinners[gNum];
      if (shouldIncomingSlotWin(current, { team: normTeam, actor, submittedAt }, game)) {
        slotWinners[gNum] = { team: normTeam, actor };
      }
    };

    // Pass 1: Ledger entries establish verified actor provenance per game
    for (const [gNumStr, gCert] of Object.entries(ledgerGames)) {
      const gNum = Number(gNumStr);
      const cert = gCert?.certifiedPicks?.[name];
      if (cert?.pickedTeam) {
        const certActor: PickActor = cert.actor || (cert.isVegasDefault ? 'vegas_autofill' : (name === 'Elvis' ? 'elvis' : 'contender'));
        considerCandidate(gNum, cert.pickedTeam, certActor, cert.adminOverriddenAt || cert.certifiedAtKickoff);
      }
    }

    // Pass 2: Archive picks (respecting ledger actor if slot matches vegas_autofill so stale archive autofills don't elevate to contender)
    if (arch?.picks) {
      for (const [gNumStr, rawTeam] of Object.entries(arch.picks)) {
        const gNum = Number(gNumStr);
        const ledgerCert = ledgerGames[gNum]?.certifiedPicks?.[name];
        const isMatchedAutofill =
          ledgerCert?.actor === 'vegas_autofill' &&
          normalizeTeamPickForGame(gameMap.get(gNum) || { awayTeam: '', homeTeam: '' }, rawTeam) === ledgerCert.pickedTeam;
        const actor: PickActor = name === 'Elvis' ? 'elvis' : isMatchedAutofill ? 'vegas_autofill' : 'contender';
        considerCandidate(gNum, rawTeam, actor, arch.submittedAt);
      }
    }

    // Pass 3: Live memory picks
    if (live?.picks) {
      for (const [gNumStr, rawTeam] of Object.entries(live.picks)) {
        const gNum = Number(gNumStr);
        const ledgerCert = ledgerGames[gNum]?.certifiedPicks?.[name];
        const isMatchedAutofill =
          ledgerCert?.actor === 'vegas_autofill' &&
          normalizeTeamPickForGame(gameMap.get(gNum) || { awayTeam: '', homeTeam: '' }, rawTeam) === ledgerCert.pickedTeam;
        const actor: PickActor = name === 'Elvis' ? 'elvis' : isMatchedAutofill ? 'vegas_autofill' : 'contender';
        considerCandidate(gNum, rawTeam, actor, live.submittedAt);
      }
    }

    // Pass 4: Cloud picks (contender submissions from mobile/web & synced Elvis sheet)
    if (cloud?.picks) {
      for (const [gNumStr, rawTeam] of Object.entries(cloud.picks)) {
        const gNum = Number(gNumStr);
        if (name === 'Elvis') {
          considerCandidate(gNum, rawTeam, 'elvis', cloud.submittedAt);
          continue;
        }
        const ledgerCert = ledgerGames[gNum]?.certifiedPicks?.[name];
        const normTeam = gameMap.get(gNum)
          ? normalizeTeamPickForGame(gameMap.get(gNum)!, rawTeam)
          : (typeof rawTeam === 'string' ? rawTeam.trim() : null);
        // If cloud holds the exact autofill pick without a submittedAt, treat it as vegas_autofill rather than elevating it
        const isMirroredAutofill =
          ledgerCert?.actor === 'vegas_autofill' &&
          normTeam === ledgerCert.pickedTeam &&
          !cloud.submittedAt;
        const actor: PickActor = isMirroredAutofill ? 'vegas_autofill' : 'contender';
        considerCandidate(gNum, rawTeam, actor, cloud.submittedAt);
      }
    }

    const finalPicks: Record<number, string> = {};
    for (const [gNumStr, slot] of Object.entries(slotWinners)) {
      finalPicks[Number(gNumStr)] = slot.team;
    }

    const hasAnyPick = Object.keys(finalPicks).length > 0;
    let tiebreaker: number | '' = '';
    const candidateTbs = [cloud?.tiebreaker, live?.tiebreaker, arch?.tiebreaker];
    for (const tb of candidateTbs) {
      if (tb !== undefined && tb !== null && tb !== '') {
        const num = typeof tb === 'number' ? tb : parseInt(String(tb), 10);
        if (!isNaN(num) && num >= 0 && num <= 200) {
          tiebreaker = num;
          break;
        }
      }
    }

    const hasNonAutofillPick = Object.values(slotWinners).some(s => s.actor !== 'vegas_autofill');
    const submittedAt = hasNonAutofillPick
      ? (cloud?.submittedAt || live?.submittedAt || arch?.submittedAt)
      : (live?.submittedAt || arch?.submittedAt);

    resolved[name] = {
      contenderName: name,
      picks: finalPicks,
      tiebreaker: hasAnyPick ? tiebreaker : '',
      ...(submittedAt ? { submittedAt } : {}),
      week: weekNumber,
    };
  }

  return resolved;
}
