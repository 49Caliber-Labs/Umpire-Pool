import { Game } from '../types';

export type LeaguePhase = 
  | 'PRE_WEEK'      // 0 games kicked off
  | 'TNF_LIVE'      // Early-week opener (Wed/Thu/Fri) is live or delayed
  | 'TNF_FINAL'     // Early-week opener is final (Triggers Friday Night Wire)
  | 'SUNDAY_LIVE'   // Weekend/Sunday slate is underway (includes Saturday slates)
  | 'SNF_FINAL'     // Sunday night slate is final (Triggers Sunday Night Recap)
  | 'MNF_LIVE'      // Finale / Monday/Tuesday night game is underway
  | 'MNF_FINAL'     // All playable weekly games final (Triggers Tuesday Final & Standings Freeze)
  | 'WEEK_FROZEN';  // Standings frozen & archived

export interface LeaguePulse {
  phase: LeaguePhase;
  phaseLabel: string;
  phaseDescription: string;
  currentWeek: number;
  totalGames: number;
  finalGames: number;
  liveGames: number;
  pendingGames: number;
  delayedGames?: number;
  canceledOrPostponedGames?: number;
  allGamesFinal: boolean;
  hasTNF: boolean;
  tnfFinal: boolean;
  snfFinal: boolean;
  mnfFinal: boolean;
  recommendedDispatch: 'friday' | 'sunday' | 'tuesday' | null;
  canAdvanceWeek: boolean;
}

function getDayShortLower(g: Game): string {
  return (g.day || '').trim().toLowerCase();
}

/**
 * Pure evaluator for the Official League Clock.
 * Resilient across all dynamic NFL swing schedules:
 * - Wednesday openers (Christmas / Thanksgiving-eve)
 * - Multi-game Thursdays (Thanksgiving tripleheader)
 * - Friday games (Brazil opener / Black Friday / Christmas)
 * - Saturday double/tripleheaders (Weeks 15-18 & Wild Card/Divisional)
 * - Monday doubleheaders, zero-Monday weeks (Week 18 / Super Bowl), and Tuesday weather-makeup games
 * - Weather delays (`delayed`), postponements (`postponed`), and cancellations (`canceled`)
 */
export function evaluateLeaguePulse(games: Game[]): LeaguePulse {
  const totalGames = games.length;
  if (totalGames === 0) {
    return {
      phase: 'PRE_WEEK',
      phaseLabel: 'Pre-Kickoff',
      phaseDescription: 'Picks open for all matchups',
      currentWeek: 14,
      totalGames: 0,
      finalGames: 0,
      liveGames: 0,
      pendingGames: 0,
      delayedGames: 0,
      canceledOrPostponedGames: 0,
      allGamesFinal: false,
      hasTNF: false,
      tnfFinal: false,
      snfFinal: false,
      mnfFinal: false,
      recommendedDispatch: null,
      canAdvanceWeek: false
    };
  }

  const currentWeek = games.find(g => typeof g.week === 'number' && g.week > 0)?.week || games[0]?.week || 14;
  // Exclude canceled/postponed games from playableGames so a canceled/postponed NFL game never stalls allGamesFinal,
  // while keeping 'delayed' games inside playableGames so rollover safely waits for weather-delayed games to finish!
  const playableGames = games.filter(g => g.status !== 'canceled' && g.status !== 'postponed');
  const canceledOrPostponedGames = totalGames - playableGames.length;
  const effectiveTotalGames = playableGames.length;
  const finalGames = playableGames.filter(g => g.status === 'final').length;
  const delayedGames = playableGames.filter(g => g.status === 'delayed').length;
  const liveGames = playableGames.filter(g => g.status === 'in_progress' || g.status === 'delayed').length;
  const pendingGames = playableGames.filter(g => g.status === 'scheduled' || !g.status).length;
  const allGamesFinal = finalGames === effectiveTotalGames && effectiveTotalGames > 0;

  // Early-week opener anchor: handles Wed + Thu (anchor on last Thu if Thu exists, else Wed, or explicit isTNF)
  const thursdayGames = playableGames.filter(g =>
    g.isTNF || getDayShortLower(g).startsWith('thu') || (g.kickoffTime && g.kickoffTime.toLowerCase().includes('thu'))
  );
  const wednesdayGames = playableGames.filter(g => getDayShortLower(g).startsWith('wed'));
  const earlyOpenerPool = thursdayGames.length > 0 ? thursdayGames : wednesdayGames;
  const tnfGame = earlyOpenerPool.length > 0 ? earlyOpenerPool[earlyOpenerPool.length - 1] : undefined;

  // Finale / MNF anchor: handles Monday games, Tuesday weather-rescheduled games, explicit isMNF, or Week 18/Super Bowl finale
  const lateFinaleGames = playableGames.filter(g => {
    const d = getDayShortLower(g);
    return g.isMNF || d.startsWith('mon') || d.startsWith('tue') || (g.kickoffTime && g.kickoffTime.toLowerCase().includes('mon'));
  });
  const mnfGames = lateFinaleGames.length > 0
    ? lateFinaleGames
    : (playableGames.length > 0 ? [playableGames[playableGames.length - 1]] : []);
  const mnfGame = mnfGames.length > 0 ? mnfGames[mnfGames.length - 1] : undefined;

  // Weekend / Sunday slate (includes Fri/Sat/Sun games that are neither the early opener nor the finale)
  const sundaySlateGames = playableGames.filter(g => {
    if (mnfGames.includes(g)) return false;
    const d = getDayShortLower(g);
    if (d.startsWith('wed') || d.startsWith('thu')) return false;
    return true;
  });

  const snfGame = playableGames.find(g =>
    !mnfGames.includes(g) && (
      g.isSNF ||
      (g.day && g.day.toLowerCase().includes('sun night')) ||
      (g.kickoffTime && g.kickoffTime.toLowerCase().includes('sun night')) ||
      (getDayShortLower(g).startsWith('sun') && g.kickoffTime && (g.kickoffTime.includes('5:') || g.kickoffTime.includes('8:')))
    )
  ) || (sundaySlateGames.length > 0 ? sundaySlateGames[sundaySlateGames.length - 1] : undefined);

  // Only treat Sunday Night as distinct from MNF when there are actual post-Sunday games (e.g. Mon/Tue)
  const hasDistinctPostSundayFinale = lateFinaleGames.some(g => {
    const d = getDayShortLower(g);
    return d.startsWith('mon') || d.startsWith('tue');
  });
  const mnfGamesCount = hasDistinctPostSundayFinale ? mnfGames.length : 0;
  const nonMnfCount = Math.max(1, effectiveTotalGames - mnfGamesCount);

  const tnfFinal = Boolean(tnfGame && tnfGame.status === 'final');
  const tnfLive = Boolean(tnfGame && (tnfGame.status === 'in_progress' || tnfGame.status === 'delayed'));
  const snfFinal = Boolean(
    hasDistinctPostSundayFinale &&
    snfGame &&
    snfGame.status === 'final' &&
    finalGames >= nonMnfCount
  );
  const mnfFinal = allGamesFinal || (mnfGames.length > 0 && mnfGames.every(g => g.status === 'final') && finalGames >= effectiveTotalGames);
  const mnfLive = mnfGames.some(g => g.status === 'in_progress' || g.status === 'delayed');

  let phase: LeaguePhase = 'PRE_WEEK';
  let phaseLabel = 'Pre-Kickoff';
  let phaseDescription = 'All sheets open for contender picks';
  let recommendedDispatch: 'friday' | 'sunday' | 'tuesday' | null = null;

  if (allGamesFinal) {
    phase = 'MNF_FINAL';
    phaseLabel = 'Week Complete (All Games Final)';
    phaseDescription = `All ${effectiveTotalGames} playable games final${canceledOrPostponedGames > 0 ? ` (${canceledOrPostponedGames} push/postponed)` : ''}. The Weekly Final ready.`;
    recommendedDispatch = 'tuesday';
  } else if (mnfLive && hasDistinctPostSundayFinale) {
    phase = 'MNF_LIVE';
    phaseLabel = delayedGames > 0 ? 'Finale Weather Delay' : 'Monday Night Football Live';
    phaseDescription = 'Final game underway. Tiebreaker points deciding the crown.';
  } else if (snfFinal || (hasDistinctPostSundayFinale && finalGames >= nonMnfCount && !mnfFinal)) {
    phase = 'SNF_FINAL';
    phaseLabel = 'Sunday Slate Final';
    phaseDescription = 'Sunday action wrapped. Sunday Night Live ready.';
    recommendedDispatch = 'sunday';
  } else if (liveGames > 0 && (!tnfLive || finalGames > 0)) {
    phase = 'SUNDAY_LIVE';
    phaseLabel = delayedGames > 0 ? `NFL Action (${delayedGames} Delayed)` : 'NFL Action Live';
    phaseDescription = `${liveGames} active game${liveGames === 1 ? '' : 's'} on the board`;
  } else if (tnfFinal) {
    phase = 'TNF_FINAL';
    phaseLabel = 'Opener Final';
    phaseDescription = 'Early-week opener final. The Friday Wire and Injury Report ready.';
    recommendedDispatch = 'friday';
  } else if (tnfLive) {
    phase = 'TNF_LIVE';
    phaseLabel = 'Early-Week Opener Live';
    phaseDescription = 'Opening game in progress. Remaining games unlocked.';
  }

  return {
    phase,
    phaseLabel,
    phaseDescription,
    currentWeek,
    totalGames,
    finalGames,
    liveGames,
    pendingGames,
    delayedGames,
    canceledOrPostponedGames,
    allGamesFinal,
    hasTNF: Boolean(tnfGame),
    tnfFinal,
    snfFinal,
    mnfFinal,
    recommendedDispatch,
    canAdvanceWeek: allGamesFinal
  };
}
