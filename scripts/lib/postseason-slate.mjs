// Picks the bowl/CFP games that stand in for "this week's slate" once the regular season is over.
//
// The weekly slate (allGames -> This Week, Up Next, conference pages, "Your Teams") used to come
// only from CFBD seasonType 'regular', under the last week with a poll. After Army-Navy that left
// a one-game slate for the whole bowl season (confirmed 2026-12-17: allGames held only
// 2026-wk15-navy-army while 40 postseason games sat in CFBD). CFBD files every bowl and CFP game
// under seasonType 'postseason', week 1 (confirmed live 2026-12-17), so there's no "week" to pick
// -- a rolling window around today does that job instead.

const DAY_MS = 24 * 60 * 60 * 1000;
// Keep the last two days' finals on the board, and look five days ahead: a 7-day span, so the
// bare weekday the slate tables print ("SAT 3:30 PM") never names two different dates.
export const LOOKBACK_DAYS = 2;
export const LOOKAHEAD_DAYS = 5;
// A regular-season game this long past kickoff and still not completed was cancelled or never
// got its score recorded -- it shouldn't hold the site in regular-season mode all winter.
const STALE_MS = DAY_MS;

const startMs = (g) => (g && g.startDate ? Date.parse(g.startDate) : NaN);

// True once every regular-season game has either finished or is more than a day past kickoff.
export function regularSeasonOver(regularGames, now = new Date()) {
  const t = now.getTime();
  return regularGames.every((g) => {
    if (!g || g.completed) return true;
    const s = startMs(g);
    return !Number.isNaN(s) && s < t - STALE_MS;
  });
}

// Postseason games from LOOKBACK_DAYS ago through LOOKAHEAD_DAYS ahead. If nothing is coming up
// inside that window (e.g. the gap before the title game), stretch it to the end of the day of
// the next game, so Up Next and This Week still have something ahead to show. Games with no
// start date yet (a CFP round whose matchup isn't set) are left out until they get one.
export function postseasonWindow(postGames, now = new Date()) {
  const t = now.getTime();
  const dated = postGames.filter((g) => g && g.homeTeam && g.awayTeam && !Number.isNaN(startMs(g)));
  const from = t - LOOKBACK_DAYS * DAY_MS;
  let to = t + LOOKAHEAD_DAYS * DAY_MS;
  const upcoming = dated.map(startMs).filter((s) => s >= t).sort((a, b) => a - b);
  if (upcoming.length && upcoming[0] > to) to = upcoming[0] + DAY_MS;
  return dated
    .filter((g) => startMs(g) >= from && startMs(g) <= to)
    .sort((a, b) => startMs(a) - startMs(b));
}
