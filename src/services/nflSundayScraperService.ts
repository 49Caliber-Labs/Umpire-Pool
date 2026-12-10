import https from 'https';

export interface SundayGameSummary {
  name: string;
  shortName: string;
  homeTeam: string;
  awayTeam: string;
  homeScore: number;
  awayScore: number;
  winner: string;
  loser: string;
  status: string;
  isUpset: boolean;
  notes: string;
}

export interface NflSundayReport {
  games: SundayGameSummary[];
  topUpsets: string[];
  marqueeStories: string[];
  feedUnavailable?: boolean;
}

function escapeHtml(raw: string): string {
  return String(raw || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function fetchJson<T>(url: string): Promise<T> {
  return new Promise((resolve, reject) => {
    const req = https.get(url, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'
      },
      timeout: 6500
    }, res => {
      if (res.statusCode !== 200) {
        res.resume();
        return reject(new Error(`Status ${res.statusCode}`));
      }
      let body = '';
      res.on('data', chunk => body += chunk);
      res.on('end', () => {
        try {
          resolve(JSON.parse(body) as T);
        } catch (e: any) {
          reject(e);
        }
      });
    });
    req.on('error', reject);
    req.on('timeout', () => {
      req.destroy();
      reject(new Error('Fetch timeout'));
    });
  });
}

const EMPTY_LIVE_SUNDAY_REPORT: NflSundayReport = {
  games: [],
  topUpsets: [],
  marqueeStories: [],
  feedUnavailable: true
};

/**
 * Scrapes live Sunday NFL scores and news from ESPN public web feeds.
 * Strictly zero fabricated/mock game scores: if ESPN is unreachable or no Sunday
 * games have concluded yet, returns an empty report (`feedUnavailable: true`) so
 * dispatches rely exclusively on verified `poolState.games` results.
 */
export async function scrapeSundayNflAction(weekNumber?: number): Promise<NflSundayReport> {
  if (typeof window !== 'undefined' || !https || typeof https.get !== 'function') {
    return EMPTY_LIVE_SUNDAY_REPORT;
  }
  try {
    const scoreboardUrl = weekNumber && weekNumber > 0
      ? (weekNumber > 18
          ? `https://site.web.api.espn.com/apis/site/v2/sports/football/nfl/scoreboard?seasontype=3&week=${weekNumber >= 22 ? 5 : weekNumber - 18}`
          : `https://site.web.api.espn.com/apis/site/v2/sports/football/nfl/scoreboard?seasontype=2&week=${weekNumber}`)
      : 'https://site.web.api.espn.com/apis/site/v2/sports/football/nfl/scoreboard';

    const [scoreboardData, newsData] = await Promise.all([
      fetchJson<any>(scoreboardUrl).catch(() => null),
      fetchJson<any>('https://site.web.api.espn.com/apis/site/v2/sports/football/nfl/news').catch(() => null)
    ]);

    const games: SundayGameSummary[] = [];
    const topUpsets: string[] = [];
    const marqueeStories: string[] = [];

    if (scoreboardData && Array.isArray(scoreboardData.events)) {
      for (const ev of scoreboardData.events) {
        const comp = ev.competitions?.[0];
        if (!comp) continue;

        const homeComp = comp.competitors?.find((c: any) => c.homeAway === 'home');
        const awayComp = comp.competitors?.find((c: any) => c.homeAway === 'away');
        if (!homeComp || !awayComp) continue;

        const homeScore = parseInt(homeComp.score || '0', 10);
        const awayScore = parseInt(awayComp.score || '0', 10);
        const isFinal = ev.status?.type?.completed === true;

        if (isFinal) {
          const isTie = homeScore === awayScore;
          const homeWon = homeScore > awayScore;
          const winner = isTie ? `${awayComp.team.displayName} / ${homeComp.team.displayName} (TIE)` : (homeWon ? homeComp.team.displayName : awayComp.team.displayName);
          const loser = isTie ? 'Push' : (homeWon ? awayComp.team.displayName : homeComp.team.displayName);
          const odds = comp.odds?.[0];
          const awayWasFav = Boolean(odds?.awayTeamOdds?.favorite);
          const homeWasFav = Boolean(odds?.homeTeamOdds?.favorite);
          const isUpset = !isTie && ((awayWasFav && homeWon) || (homeWasFav && !homeWon) || (!awayWasFav && !homeWasFav && !homeWon));

          const summary: SundayGameSummary = {
            name: ev.name || `${awayComp.team.displayName} at ${homeComp.team.displayName}`,
            shortName: `${awayComp.team.abbreviation || awayComp.team.shortDisplayName} @ ${homeComp.team.abbreviation || homeComp.team.shortDisplayName}`,
            homeTeam: homeComp.team.displayName,
            awayTeam: awayComp.team.displayName,
            homeScore,
            awayScore,
            winner,
            loser,
            status: 'Final',
            isUpset,
            notes: isTie
              ? `${awayComp.team.displayName} and ${homeComp.team.displayName} deadlocked ${awayScore}-${homeScore}.`
              : `${winner} defeated ${loser} ${Math.max(homeScore, awayScore)}-${Math.min(homeScore, awayScore)}.`
          };
          games.push(summary);

          if (isUpset) {
            topUpsets.push(`${winner} (${Math.max(homeScore, awayScore)}-${Math.min(homeScore, awayScore)}) over ${loser}`);
          }
        }
      }
    }

    if (newsData && Array.isArray(newsData.articles)) {
      for (const article of newsData.articles.slice(0, 4)) {
        if (article.headline) {
          marqueeStories.push(String(article.headline));
        }
      }
    }

    if (games.length > 0 || marqueeStories.length > 0) {
      return {
        games: games.slice(0, 6),
        topUpsets: topUpsets.slice(0, 3),
        marqueeStories: marqueeStories.slice(0, 3),
        feedUnavailable: false
      };
    }
  } catch (err: any) {
    console.warn('[Sunday Scraper] Live ESPN Sunday wire unavailable:', err.message);
  }

  return EMPTY_LIVE_SUNDAY_REPORT;
}

/**
 * Renders the Sunday NFL Action & Big Upsets wire HTML module.
 * Follows strict single-quote constraints: ALL HTML attributes use single quotes.
 * Renders an empty string when live feed has 0 completed games so zero fake scores ever appear.
 */
export function renderSundayActionAndUpsetsHtml(report: NflSundayReport): string {
  if (!report || (report.games.length === 0 && report.marqueeStories.length === 0)) {
    return '';
  }

  const upsetsHtml = report.topUpsets.length > 0
    ? report.topUpsets.map(up =>
        `<li style='margin-bottom:6px; color:#991b1b; font-weight:600;'>🚨 <strong>UPSET ALERT:</strong> ${escapeHtml(up)}</li>`
      ).join('')
    : `<li style='margin-bottom:6px; color:#334155;'>Favorites held serve across completed matchups on the live wire.</li>`;

  const storiesHtml = report.marqueeStories.map(st =>
    `<li style='margin-bottom:4px; color:#334155;'>• ${escapeHtml(st)}</li>`
  ).join('');

  const gamePillsHtml = report.games.map(g => {
    const borderStyle = g.isUpset ? 'border:1px solid #f87171; background:#fef2f2;' : 'border:1px solid #cbd5e1; background:#ffffff;';
    const tag = g.isUpset ? "<span style='color:#dc2626; font-size:9px; font-weight:800; text-transform:uppercase;'>UPSET</span>" : "<span style='color:#059669; font-size:9px; font-weight:800; text-transform:uppercase;'>FINAL</span>";

    return `<div style='${borderStyle} border-radius:6px; padding:8px 10px; min-width:140px; flex:1;'>
      <div style='display:flex; justify-content:space-between; align-items:center; margin-bottom:4px;'>
        <span style='font-size:10px; color:#64748b; font-weight:bold;'>${escapeHtml(g.shortName)}</span>
        ${tag}
      </div>
      <div style='font-size:12px; font-weight:bold; color:#0f172a;'>
        ${escapeHtml(g.winner)}
      </div>
      <div style='font-size:11px; color:#475569;'>
        ${g.loser === 'Push' ? `Tied (${g.awayScore}-${g.homeScore})` : `Def. ${escapeHtml(g.loser)} (${Math.max(g.homeScore, g.awayScore)}-${Math.min(g.homeScore, g.awayScore)})`}
      </div>
    </div>`;
  }).join('');

  return `<div style='background:#ffffff; border:1px solid #d4af37; border-radius:8px; overflow:hidden; margin-bottom:18px; box-shadow:0 2px 4px rgba(0,0,0,0.05);'>
  <div style='background:#064e3b; padding:10px 14px; border-bottom:2px solid #d4af37; display:flex; justify-content:space-between; align-items:center;'>
    <span style='color:#fef08a; font-weight:bold; font-size:13px; text-transform:uppercase; letter-spacing:1px;'>⚡ SUNDAY NFL ACTION WIRE & BIG UPSETS</span>
    <span style='color:#a7f3d0; font-size:11px; font-style:italic;'>Scraped Live Dispatch</span>
  </div>
  
  <div style='padding:14px;'>
    ${gamePillsHtml ? `<div style='display:flex; flex-wrap:wrap; gap:8px; margin-bottom:14px;'>${gamePillsHtml}</div>` : ''}

    <div style='background:#fef2f2; border:1px solid #fecaca; border-radius:6px; padding:10px 12px; margin-bottom:${storiesHtml ? '12px' : '0'};'>
      <div style='font-size:11px; font-weight:bold; color:#991b1b; text-transform:uppercase; margin-bottom:4px;'>💥 Sunday Underdog Bite & Bracket Busters</div>
      <ul style='margin:0; padding-left:18px; font-size:12px; line-height:1.5;'>
        ${upsetsHtml}
      </ul>
    </div>

    ${storiesHtml ? `<div style='background:#f8fafc; border:1px solid #e2e8f0; border-radius:6px; padding:10px 12px;'>
      <div style='font-size:11px; font-weight:bold; color:#0f766e; text-transform:uppercase; margin-bottom:4px;'>📰 Live Scraped NFL Headlines</div>
      <ul style='margin:0; padding-left:18px; font-size:11px; line-height:1.4;'>
        ${storiesHtml}
      </ul>
    </div>` : ''}
  </div>
</div>`;
}
