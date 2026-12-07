// CFP first-round schedule data for Playoff Watch, by season.
//
// FIRST_ROUND_DATES: the two-day window, from the CFP's schedule published before the season
// (collegefootballplayoff.com, 2026-06-01): one game Friday night, three on Saturday.
//
// FIRST_ROUND_GAMES: each real first-round game, added once Selection Day sets the bracket. Keyed
// by an order-independent pair of team ids (pairKey), never by seed slot -- the page builds its
// own projected bracket (computeField in teams.js), which can differ from the real one, and a
// projected matchup that isn't a real game must not show a real game's kickoff.
// 2026: bracket set Sun Dec 6. Matchup-to-slot from CBS Sports and SI; networks follow the CFP's
// published slot table (noon = ABC/ESPN; 3:30 and 7:30 = TNT/truTV/HBO Max), which matches SI
// (CBS swapped the noon and 3:30 networks).
//
// A season with no entry shows no dates; a pair with no entry shows just "AT <HOST>".

export const FIRST_ROUND_DATES = { 2026: 'Dec 18–19' };

export const FIRST_ROUND_GAMES = {
  2026: {
    'byu|indiana': { kickoff: '2026-12-18T20:00:00-05:00', tv: 'ESPN' },
    'iowa|tennessee': { kickoff: '2026-12-19T12:00:00-05:00', tv: 'ABC/ESPN' },
    'boise-state|texas': { kickoff: '2026-12-19T15:30:00-05:00', tv: 'TNT/truTV/HBO Max' },
    'miami|texas-tech': { kickoff: '2026-12-19T19:30:00-05:00', tv: 'TNT/truTV/HBO Max' },
  },
};

// FINAL_BRACKET: the real 12-team field once Selection Day sets it, so Playoff Watch shows the
// committee's bracket instead of its own projection (computeField in teams.js), which can't know
// who won the title games and so can miss an unranked champion. 2026: seeds per CBS Sports and SI
// (they agree); champions confirmed against data/current.json's title-game results (Georgia over
// Texas, Utah over Texas Tech, Wake Forest over Miami, Indiana over UCLA, Boise State over San
// Diego State). Boise State wasn't in the committee's final top 25 -- the 5th auto-bid put it in
// at the 12 seed over USC, which the projection had there.
export const FINAL_BRACKET = {
  2026: {
    setOn: 'Dec 6',
    seeds: [
      'georgia', 'utah', 'notre-dame', 'wake-forest',
      'texas', 'tennessee', 'miami', 'byu', 'indiana', 'texas-tech', 'iowa', 'boise-state',
    ],
    champions: {
      SEC: 'georgia', 'Big 12': 'utah', ACC: 'wake-forest', 'Big Ten': 'indiana', 'Pac-12': 'boise-state',
    },
  },
};

export function pairKey(idA, idB) {
  return [idA, idB].sort().join('|');
}

export function firstRoundGame(season, idA, idB, games = FIRST_ROUND_GAMES) {
  return games[season]?.[pairKey(idA, idB)] ?? null;
}
