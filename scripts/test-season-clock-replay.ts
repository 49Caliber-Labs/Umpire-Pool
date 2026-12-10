/**
 * Automated Season Clock Replay & Edge-Case Verification Suite
 *
 * Simulates minute-by-minute progression through:
 *  1. Week 12 (Thanksgiving 2026: Wed Night game + 3x Thu games + Black Friday game + Sun + Mon)
 *     - Verifies Wednesday Night game completion does NOT trigger Friday Wire or Tuesday Rollover
 *     - Verifies Thursday early games (10 AM, 1:30 PM) do NOT trigger Friday Wire until Thursday night game (KC @ BUF) is final
 *     - Verifies Black Friday game does NOT confuse Sunday or Tuesday triggers
 *     - Verifies MNF concluding at 8:30 PM Monday compiles winner immediately, but does NOT roll over until Tuesday 00:00 PT
 *     - Verifies Tuesday 00:00 PT rolls over ONCE and never double-fires at 04:00 AM or 07:30 AM
 *  2. Week 16 (Christmas Friday + Saturday games + Sunday + Monday)
 *     - Verifies Friday/Saturday games do not prematurely trigger Sunday Night Recap or Tuesday Rollover
 *  3. Cancelled / Postponed Game Resilience (Bills-Bengals scenario)
 *     - Verifies a game marked 'canceled' does not deadlock `allGamesFinal` or block the Midnight PT rollover
 *  4. Anti-Drift Shield (Split-Brain Cloud Container defense)
 *     - Verifies `isWeekTransitionPermittedByCalendar(12, 13, wedNightMs)` blocks an unpatched server from pushing Week 13 into Firestore
 */
import assert from 'assert';
import { evaluateLeaguePulse } from '../src/services/leagueClockService.ts';
import {
  ensureSeasonBaselineArchive,
  loadBaselineSeasonSchedule,
  applyEspnScheduleChangesToBoard,
  loadSeasonSchedule,
  computeRolloverDeadlineMsFromKickoffs,
  getCalendarExpectedWeek,
  isWeekTransitionPermittedByCalendar
} from '../src/services/seasonScheduleService.ts';
import { Game } from '../src/types.ts';

function toBoardGames(weekNum: number): Game[] {
  const sched = loadSeasonSchedule(true);
  assert(sched && sched.weeks[weekNum], `Missing Week ${weekNum} in 2026-season.json`);
  return sched.weeks[weekNum].games.map(g => ({
    gameNumber: g.gameNumber,
    week: g.week,
    awayTeam: g.awayTeam,
    homeTeam: g.homeTeam,
    favorite: g.homeTeam,
    spread: 'EVEN',
    overUnder: 45,
    kickoffIso: g.kickoffIso,
    day: g.dayPt,
    kickoffTime: g.kickoffTimePt,
    status: 'scheduled',
    awayScore: 0,
    homeScore: 0,
    isTNF: g.isTNF,
    isSNF: g.isSNF,
    isMNF: g.isMNF
  }));
}

function shouldTriggerTuesdayRollover(
  games: Game[],
  nowMs: number,
  completedEvents: Record<string, string>
): boolean {
  const pulse = evaluateLeaguePulse(games);
  const activeWeek = pulse.currentWeek;
  const tuesdayKey = `auto-dispatch-tuesday-week-${activeWeek}`;
  const advanceKey = `auto-advance-week-${activeWeek}`;
  const kickoffs = games
    .filter(g => (g.status as string) !== 'canceled' && (g.status as string) !== 'postponed')
    .map(g => g.kickoffIso || '');
  const deadlineMs = computeRolloverDeadlineMsFromKickoffs(kickoffs);
  const isPastDeadline = deadlineMs !== null && nowMs >= deadlineMs;
  const hasCommenced = games.some(g => g.status === 'final' || g.status === 'in_progress');
  return (
    hasCommenced &&
    isPastDeadline &&
    pulse.allGamesFinal &&
    (!completedEvents[tuesdayKey] || !completedEvents[advanceKey])
  );
}

function runReplaySuite() {
  const sched = loadSeasonSchedule(true);
  assert(sched, '2026-season.json must load cleanly');
  assert.strictEqual(sched.totalRegularSeasonGames, 272, 'Expected 272 regular-season NFL games');
  assert.strictEqual(Object.keys(sched.weeks).length, 18, 'Expected 18 regular-season weeks');
  console.log('✓ Test 0: 2026-season.json loaded with all 18 weeks and 272 regular-season games.');

  // =========================================================================
  // SCENARIO 1: WEEK 12 THANKSGIVING SLATE (WED + 3x THU + BLACK FRIDAY + SUN + MON)
  // =========================================================================
  const w12 = toBoardGames(12);
  const completed12: Record<string, string> = {};

  // 1A: Wednesday Night (Nov 25, 2026 6:22 PM PT -> 2026-11-26T02:22:00Z) while Game 1 GB @ LAR is in progress
  w12[0].status = 'in_progress';
  const wed622pmMs = Date.parse('2026-11-26T02:22:00Z');
  assert.strictEqual(
    shouldTriggerTuesdayRollover(w12, wed622pmMs, completed12),
    false,
    'Wednesday 6:22 PM PT must NEVER trigger Tuesday rollover'
  );

  // Verify Anti-Drift Shield blocks any unpatched server trying to push Week 13 on Wednesday night
  const driftCheckWed = isWeekTransitionPermittedByCalendar(12, 13, wed622pmMs, sched);
  assert.strictEqual(driftCheckWed.allowed, false, 'Anti-drift shield must block Week 12 -> 13 jump on Wednesday night');
  assert.strictEqual(driftCheckWed.expectedWeek, 12, 'Calendar expected week on Wed Nov 25 must be Week 12');

  // 1B: Wednesday Night 9:00 PM PT after Game 1 GB @ LAR finishes
  w12[0].status = 'final';
  w12[0].officialWinner = w12[0].homeTeam;
  const pulseAfterWed = evaluateLeaguePulse(w12);
  assert.strictEqual(pulseAfterWed.tnfFinal, false, 'Wednesday game finishing must NOT mark TNF final');
  assert.strictEqual(pulseAfterWed.allGamesFinal, false, '1 of 16 games final must NOT mark allGamesFinal');

  // 1C: Thanksgiving Thursday early games (Game 2 CHI @ DET and Game 3 PHI @ DAL final, Game 4 KC @ BUF still in progress)
  w12[1].status = 'final';
  w12[2].status = 'final';
  w12[3].status = 'in_progress';
  const pulseMidThu = evaluateLeaguePulse(w12);
  assert.strictEqual(
    pulseMidThu.tnfFinal,
    false,
    'Friday Wire must wait for the Thursday night capper (Game 4 KC @ BUF), not fire after morning Thanksgiving games'
  );

  // 1D: Thursday Night Game 4 KC @ BUF finishes
  w12[3].status = 'final';
  const pulseAfterThuNight = evaluateLeaguePulse(w12);
  assert.strictEqual(pulseAfterThuNight.tnfFinal, true, 'TNF Final must turn true once the final Thursday game finishes');
  assert.strictEqual(pulseAfterThuNight.recommendedDispatch, 'friday', 'Friday Wire recommended after Thursday slate finishes');

  // 1E: Black Friday Game 5 DEN @ PIT finishes
  w12[4].status = 'final';
  const fri4pmMs = Date.parse('2026-11-28T00:00:00Z');
  assert.strictEqual(shouldTriggerTuesdayRollover(w12, fri4pmMs, completed12), false, 'Black Friday completion must not roll over week');

  // 1F: Sunday afternoon & SNF finish (Games 6..15 final, Game 16 MNF CAR @ TB scheduled)
  for (let i = 5; i <= 14; i++) {
    w12[i].status = 'final';
  }
  const pulseAfterSnf = evaluateLeaguePulse(w12);
  assert.strictEqual(pulseAfterSnf.snfFinal, true, 'SNF Final must trigger after Sunday night game with 15/16 final');
  assert.strictEqual(pulseAfterSnf.recommendedDispatch, 'sunday', 'Sunday Night Live dispatch recommended after SNF');

  // 1G: Monday Night (Nov 30, 2026 8:35 PM PT -> 2026-12-01T04:35:00Z): Game 16 CAR @ TB finishes
  w12[15].status = 'final';
  const mon835pmMs = Date.parse('2026-12-01T04:35:00Z');
  const pulseAfterMnf = evaluateLeaguePulse(w12);
  assert.strictEqual(pulseAfterMnf.allGamesFinal, true, 'All 16 games final after MNF');
  assert.strictEqual(
    shouldTriggerTuesdayRollover(w12, mon835pmMs, completed12),
    false,
    'At 8:35 PM PT Monday night (before midnight), rollover must wait until Midnight PT (2026-12-01T08:00:00Z)'
  );

  // 1H: Tuesday 00:00:05 PT (2026-12-01T08:00:05Z) -> Rollover fires ONCE
  const tueMidnightMs = Date.parse('2026-12-01T08:00:05Z');
  assert.strictEqual(
    shouldTriggerTuesdayRollover(w12, tueMidnightMs, completed12),
    true,
    'At Tuesday 00:00:05 PT with all 16 games final, Tuesday rollover MUST fire'
  );
  completed12['auto-dispatch-tuesday-week-12'] = new Date(tueMidnightMs).toISOString();
  completed12['auto-advance-week-12'] = new Date(tueMidnightMs).toISOString();

  // 1I: Tuesday 04:00 AM PT and 07:30 AM PT -> Must NEVER re-fire
  const tue4amMs = Date.parse('2026-12-01T12:00:00Z');
  const tue730amMs = Date.parse('2026-12-01T15:30:00Z');
  assert.strictEqual(shouldTriggerTuesdayRollover(w12, tue4amMs, completed12), false, '4:00 AM PT must NOT re-trigger rollover');
  assert.strictEqual(shouldTriggerTuesdayRollover(w12, tue730amMs, completed12), false, '7:30 AM PT must NOT re-trigger rollover');
  console.log('✓ Test 1: Week 12 Thanksgiving (Wed + 3x Thu + Black Fri + Sun + Mon) passed all 9 chronological gates.');

  // =========================================================================
  // SCENARIO 2: WEEK 16 CHRISTMAS FRIDAY + SATURDAY TRIPLEHEADER
  // =========================================================================
  const w16 = toBoardGames(16);
  const completed16: Record<string, string> = {};
  // Mark Thursday, Friday, and Saturday games final
  for (const g of w16) {
    if (g.day === 'Thu' || g.day === 'Fri' || g.day === 'Sat') {
      g.status = 'final';
    }
  }
  const pulseSatNight16 = evaluateLeaguePulse(w16);
  assert.strictEqual(pulseSatNight16.snfFinal, false, 'Saturday games finishing in Week 16 must NOT trigger Sunday Night Recap');
  assert.strictEqual(pulseSatNight16.allGamesFinal, false, 'Saturday games finishing must NOT mark Week 16 complete');
  for (const g of w16) g.status = 'final';
  const w16Deadline = sched.weeks[16].rolloverDeadlineMs;
  assert.strictEqual(shouldTriggerTuesdayRollover(w16, w16Deadline - 60_000, completed16), false, 'Week 16 must not roll over 1 min before midnight');
  assert.strictEqual(shouldTriggerTuesdayRollover(w16, w16Deadline + 1_000, completed16), true, 'Week 16 rolls over at Midnight PT after last game');
  console.log('✓ Test 2: Week 16 Christmas Friday + Saturday slate passed all gates.');

  // =========================================================================
  // SCENARIO 3: CANCELLED GAME RESILIENCE (BILLS-BENGALS SCENARIO)
  // =========================================================================
  const w13 = toBoardGames(13);
  const completed13: Record<string, string> = {};
  for (let i = 0; i < w13.length - 1; i++) {
    w13[i].status = 'final';
  }
  // Suppose the final game is canceled by the NFL
  (w13[w13.length - 1] as any).status = 'canceled';
  const pulseWithCanceled = evaluateLeaguePulse(w13);
  assert.strictEqual(
    pulseWithCanceled.allGamesFinal,
    true,
    'A canceled NFL game must be excluded from playable games so allGamesFinal still completes cleanly'
  );
  const w13Deadline = sched.weeks[13].rolloverDeadlineMs;
  assert.strictEqual(
    shouldTriggerTuesdayRollover(w13, w13Deadline + 5_000, completed13),
    true,
    'Week with a canceled game still rolls over cleanly at Midnight PT once all remaining games are final'
  );
  console.log('✓ Test 3: Canceled/Postponed NFL game resilience passed.');

  // =========================================================================
  // SCENARIO 4: ALL 18 WEEKS MONOTONIC ROLLOVER DEADLINE VERIFICATION
  // =========================================================================
  let prevDeadline = 0;
  for (let w = 1; w <= 18; w++) {
    const wk = sched.weeks[w];
    assert(wk.rolloverDeadlineMs > prevDeadline, `Week ${w} rollover deadline must be strictly after Week ${w - 1}`);
    const ptParts = new Intl.DateTimeFormat('en-US', {
      timeZone: 'America/Los_Angeles',
      hour: 'numeric',
      minute: 'numeric',
      hour12: false
    }).formatToParts(new Date(wk.rolloverDeadlineMs));
    const hr = parseInt(ptParts.find(p => p.type === 'hour')?.value || '99', 10) % 24;
    const min = parseInt(ptParts.find(p => p.type === 'minute')?.value || '99', 10);
    assert.strictEqual(hr, 0, `Week ${w} rollover deadline must be exactly 00:00 PT (got hour ${hr})`);
    assert.strictEqual(min, 0, `Week ${w} rollover deadline must be exactly 00:00 PT (got minute ${min})`);
    prevDeadline = wk.rolloverDeadlineMs;
  }
  console.log('✓ Test 4: All 18 weeks of the 2026 season verified to roll over at exact 00:00 Midnight America/Los_Angeles.');

  // =========================================================================
  // SCENARIO 5: BASELINE ARCHIVE + IN-PLACE SWING SCHEDULE / WEATHER DELAY / FLEX RESILIENCE
  // =========================================================================
  ensureSeasonBaselineArchive();
  const baseline = loadBaselineSeasonSchedule();
  assert(baseline && Object.keys(baseline.weeks).length === 18, 'Immutable 2026-season-baseline.json must exist with 18 weeks');

  const w14Board = toBoardGames(14);
  const kcCinSlot = w14Board.find(g => g.awayTeam.includes('Chiefs') && g.homeTeam.includes('Bengals'));
  assert(kcCinSlot, 'Week 14 board must include Kansas City Chiefs @ Cincinnati Bengals');
  const originalGameNumber = kcCinSlot.gameNumber;

  const simulatedEspnEvents = [
    {
      id: '401772900',
      date: '2026-12-13T18:00:00Z', // Flexed to Sunday 10:00 AM PT
      status: { type: { state: 'in', name: 'STATUS_DELAYED', detail: 'Weather Delay - Q2 08:14' } },
      competitions: [
        {
          competitors: [
            { homeAway: 'away', team: { displayName: 'Kansas City Chiefs' }, score: '14' },
            { homeAway: 'home', team: { displayName: 'Cincinnati Bengals' }, score: '10' }
          ]
        }
      ]
    }
  ];

  const flexed = applyEspnScheduleChangesToBoard(w14Board, simulatedEspnEvents);
  const updatedKcCin = flexed.updatedGames.find(g => g.gameNumber === originalGameNumber);
  assert(updatedKcCin, 'In-place flex MUST preserve exact gameNumber so pre-submitted picks stay anchored');
  assert.strictEqual(updatedKcCin.awayTeam, 'Kansas City Chiefs');
  assert.strictEqual(updatedKcCin.kickoffIso, '2026-12-13T18:00:00.000Z');
  assert.strictEqual(updatedKcCin.status, 'delayed');
  assert.strictEqual(updatedKcCin.isWeatherDelayed, true);
  assert(flexed.changeEvents.length >= 1, 'Schedule change events must be emitted for flex + weather delay');

  const pulseDuringDelay = evaluateLeaguePulse(flexed.updatedGames);
  assert.strictEqual(pulseDuringDelay.allGamesFinal, false, 'Weather-delayed game must block premature allGamesFinal');
  console.log('✓ Test 5: Season baseline archive + in-place flex / weather-delay resilience verified.');

  console.log('\nALL SEASON CLOCK REPLAY TESTS PASSED (0 failures).');
}

runReplaySuite();
