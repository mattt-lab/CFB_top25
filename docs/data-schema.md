# Data schema

The contract between the data-fetch pipeline (`scripts/`) and the frontend (`src/`). Every
downstream task — the fetch script, the scoring/narration scripts, and the app's data loader —
targets this shape. If it needs to change, update this file first.

## File layout

```
data/
  current.json          <- single consolidated file the frontend imports at build time
  current.sample.json   <- fixture matching this schema, generated from mock data (no live API needed)
  rivalries.json         <- static hand-maintained config (task #4), NOT fetched from any API
  rankings/
    2026-wk07.json ... 2026-wk14.json
                          <- raw per-week poll snapshots as returned by CFBD, one file per week,
                             append-only (never overwritten). This is the audit trail / source of
                             truth. current.json's `rankingsByWeek` is a derived rollup of these.
  ratings/
    2026-wk07.json ... 2026-wk14.json
                          <- per-week SP+/FPI/Elo rank snapshots, one file per week, append-only
                             (never overwritten). Forward-only capture: CFBD's /ratings/* endpoints
                             have no week parameter, so this is the ONLY historical record of the
                             computer ranks. No UI consumes it yet.
```

**Why the split:** `data/rankings/*.json` exists so a later week's fetch can never silently corrupt
an earlier week's point-in-time record — that's what makes "quality win over the team ranked #9
*in week 9*" still correct in week 12, even after that opponent falls out of the poll. `current.json`
is the single file the app actually reads; it's cheap to regenerate from the raw snapshots at fetch
time.

**Real-data change from the mockup:** the mockup split teams into `DETAILED` (7 teams with full
poll/game history, hand-authored) and `SUMMARY` (18 teams, current-state-only) purely because
hand-authoring 25 full histories was tedious. CFBD returns the same shape of data for every FBS
team uniformly — **that split doesn't exist in the real schema.** Every team in `teams` has the
same fields. Similarly, the mockup's seeded-RNG `WEEKLY_ORDER` generator (fabricating a plausible
historical ranking order) goes away entirely — `rankingsByWeek` below is real historical data, not
a simulation.

## Season changeover and the pre-committee gap

Two related facts about real CFBD data that shape this schema, both confirmed live rather than
assumed:

- **Which season is "current" isn't just the calendar year.** A season is named by the year it
  starts (the "2026 season" runs Aug 2026 → Jan 2027), and the previous season's national
  championship happens in January — so for the five months between January and July, "the
  season worth showing" started the *previous* calendar year. `scripts/lib/season.mjs` resolves
  this with an explicit rule: the previous season stays the target through the off-season, and
  the site flips forward on **August 1**, even though the new season won't have meaningful
  ranking data for another couple of months.
- **The CFP committee doesn't exist for the first ~6-10 weeks of every season** (its first
  reveal is usually week 7-11). For that whole span — which, right after the Aug 1 changeover,
  is *every* week until the committee starts — there's no `cfp` poll to rank teams by. Every
  week therefore resolves a **primary** ranking with a fallback chain: **CFP Committee → Coaches
  Poll → AP**. This is "our own analytics [SP+/FPI/Elo] + USA Today/Coaches poll stuff" filling
  the gap the committee hasn't filled yet — not a placeholder, a real published poll. Confirmed
  live: early August currently has exactly one poll on file for the upcoming season — a
  preseason Coaches Poll — with real teams, points, and first-place votes, weeks before the
  committee exists.

Everything that needs "the" cross-team ranking (Top 25 order, tiers, the Playoff Watch bracket,
time-travel, quality-win/bad-loss tagging) reads the resolved `primary` order below, **never**
`cfp` directly — `cfp` alone would be empty for a real stretch of every season.

## Game status lifecycle

`games[].status` / `teams[id].nextGame.status` as **committed to `data/current.json`** only ever
move `"scheduled"` → `"final"` — never `"in_progress"`. `fetch-cfb-data.mjs` (once daily most days,
plus extra Saturday/Monday catch-up runs -- see `.github/workflows/fetch-data.yml`) is the
only writer: it reads CFBD's plain `/games` endpoint, which only ever reports a boolean `completed`
flag plus final points, no true mid-game state. Writing `"scheduled"`/`"final"` directly from that
(for free, zero extra API calls) is also what stops a game from ever regressing from `"final"` back
to `"scheduled"` the next time this script rebuilds `games[]` from scratch.

`"in_progress"`, and the `period`/`clock` fields, only ever exist **transiently, client-side** —
never written to `data/current.json`. CFBD's `/scoreboard` endpoint used to provide this (polled
server-side every ~15 min by `fetch-live-scores.mjs`), until CFBD put it behind a paid Patreon
tier. It's replaced by `src/utils/useLiveScores.js`, which fetches ESPN's public scoreboard
directly from the visitor's browser, matches it against a game via `src/data/espnTeamMap.json`,
and overlays `status`/`period`/`clock`/scores in memory for however long that visitor's page stays
open. Covers the homepage marquee `games[]`, the full-slate table (`rankedGamesThisWeek()`'s
output -- the ranked-team subset of `allGames[]`, not every entry in it), "Your Teams", and
team-detail pages (the last two via `teams[id].nextGame`, adapted through `toPseudoGame()` since
`nextGame` is opponent-relative, not away/home-relative like `games[]`/`allGames[]`) —
`"in_progress"` only ever shows up to a visitor with a relevant page open during the game, never in
the committed JSON itself.

One consequence: win-loss records and game-log entries used to update the instant a game went
final (the old script bumped `wins`/`losses` and appended a `teams[id].games[]` entry the moment it
saw `"final"`, since the client-side replacement never writes back to committed data at all).
Records/recaps now only ever settle on `fetch-cfb-data.mjs`'s next once-daily run.

## Blurb narration sources (Stage 2)

`narrate.mjs` writes every `blurb` in this file (`games[]`, `rankedNextGames[]`, `predictions[]`,
`fieldStorylines[]`, `teams[].bubbleNote`), but it isn't always working from CFBD facts alone.
Before building its prompt, it enriches each `games[]`/`rankedNextGames[]` entry with real ESPN
detail, matched via the same `espnTeamMap.json` team-id lookup `useLiveScores.js` uses client-side
(`scripts/lib/espn-match.mjs`), then extracted by `scripts/lib/espn-game-story.mjs`:

- **A `"final"` game** — ESPN's own AP-sourced recap article (headline/description/full story
  text) plus real scoring-play and turnover detail, derived from `drives[].result` (confirmed live
  against ESPN's college-football `summary?event=` endpoint, same shape as the Seahawks_HQ sibling
  project's NFL version). When present, the LLM writes a real 2-3 sentence recap with a genuine
  narrative arc instead of a bare score line -- the article is reference material only, rephrased
  in Claude's own words, never quoted.
- **A `"scheduled"` game** — ESPN's own win-probability "Matchup Predictor" (e.g. a team favored
  98.3% to 1.7%), as extra pregame color alongside the CFBD-sourced spread/total already in use.

This enrichment is **ephemeral, not part of the committed schema above**: it's attached to an
in-memory `_espn` field, read once while building the narration prompt, and stripped back out
before `narrate.mjs` writes `data/current.json` -- the full article text and scoring-play list for
up to ~24 games every run would meaningfully bloat a file this repo commits daily, for data no
other consumer reads once the blurb text itself exists. If the ESPN match fails for a game (no
event found, a fetch error, or -- most days -- ESPN simply hasn't published a recap article yet
for a game that only just went final), that one game's blurb quietly falls back to the same plain
spread-preview/bare-score-recap treatment this file used before this enrichment step existed;
never blocks the rest of the run.

## Blurb reuse (`data/narration-cache.json`)

`narrate.mjs` only pays for items whose facts changed. The cache maps `"section:id"` (e.g.
`games:2026-wk9-florida-georgia`, `predictions:kentucky`) to `{ hash, blurb }`, plus a top-level
`promptKey` (a hash of the model, system prompt and tool schema). It is separate from `current.json`
because `fetch-cfb-data.mjs` rebuilds that file from scratch every run.

A blurb is reused only if the item's `hash` still matches: the exact facts sent to the model (including
the ESPN recap/predictor enrichment, so a recap article that appears hours after a final is still
written once), and for storylines/notes the facts of the games involving the same team(s). ESPN win
percentages are rounded to whole numbers for hashing, since they drift by tenths between runs. Changing
the model or prompt changes `promptKey` and regenerates everything. Fallback blurbs are never cached, so
a failed API call is retried on the next run, and entries for items no longer in the facts are pruned.
Each run logs "reusing N of M blurbs" and, when it calls the model, the token usage.

## `data/current.json`

```jsonc
{
  "meta": {
    "season": 2026,
    "currentWeek": 12,                    // most recent week with ANY poll data (not committee-only)
    "currentPrimarySource": "cfp",        // "cfp" | "coaches" | "ap" — which poll currentWeek's ranking actually comes from;
                                           // the frontend labels things honestly off this ("Coaches Poll" pre-committee)
                                           // rather than assume it's always committee data
    "seasonPhase": "regular",             // "regular" | "postseason" -- postseason once every regular-season game is done and CFBD
                                           // has bowl/CFP games; allGames is then the bowls/CFP from 2 days ago to 5 days ahead
                                           // (scripts/lib/postseason-slate.mjs), with ids like "2026-post-iowa-tennessee"
    "lastUpdated": "2026-11-25T13:04:00Z",
    "weeksAvailable": [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]   // every week with ANY poll (AP/Coaches/CFP), ascending
  },

  // One entry per week with ANY poll data — not committee-only; a preseason-Coaches-Poll-only
  // week (or any pre-committee week) still gets an entry here, just with `cfp: []`. Used for
  // time-travel (Top 25 Tracker + Playoff Watch only — team drilldowns always show
  // current/full-season data regardless). Each poll is an ordered array of team ids, best-ranked
  // first; `primary` is the pre-resolved CFP → Coaches → AP fallback (see "Season changeover"
  // above) — use THIS for cross-team ranking, not `cfp` directly. `cfp` may also be a shorter
  // list than 25 in early committee weeks if CFBD hasn't published a full 25 yet — treat missing
  // entries as unranked, not an error.
  "rankingsByWeek": {
    "1":  { "ap": [], "coaches": ["ohio-state", "oregon", "..."], "cfp": [], "primary": ["ohio-state", "oregon", "..."], "primarySource": "coaches" },
    "7":  { "ap": ["ohio-state", "georgia", "..."], "coaches": ["..."], "cfp": ["..."], "primary": ["..."], "primarySource": "cfp" },
    "12": { "ap": ["..."], "coaches": ["..."], "cfp": ["..."], "primary": ["..."], "primarySource": "cfp" }
  },

  // Keyed by team id (lowercase, hyphenated: slugify(name)) for O(1) lookup.
  // Every currently-ranked-or-recently-ranked team gets a full entry — no lightweight variant.
  // EXCEPTION: every team in one of the 4 Conference Tracker conferences (Big Ten, SEC, ACC, Big
  // 12) gets an entry regardless of ranked/recently-ranked status, so a standings table doesn't
  // silently drop an unranked member sitting a bye week. Free (reads teamMeta, already populated
  // from the full-season /games fetch) and deliberately asymmetric -- every other conference's
  // team universe is exactly the ranked-or-this-week's-slate rule above, unchanged.
  "teams": {
    "ohio-state": {
      "name": "Ohio State",
      "conf": "Big Ten",
      "wins": 11,
      "losses": 1,
      "sp": 1,          // SP+ rank (integer, 1 = best)
      "fpi": 2,          // ESPN FPI rank
      "elo": 1,          // Elo rank
      "hasLogo": true,   // true if public/logos/ohio-state.png exists on disk (a plain filesystem
                          // check, no network call) -- see "public/logos/*.png" below
      "ap": [3, 3, 2, 2, 2, 2, 2, 2, 2, 1, 1, 1],           // one entry per week 1-12+, null before the team is first ranked
      "coaches": [3, 3, 2, 2, 2, 3, 2, 2, 2, 1, 1, 1],
      "cfp": [null, null, null, null, null, null, 2, 2, 2, 1, 1, 1], // null before the committee's first reveal that season -- this varies year to year (confirmed live: week 7 in some seasons, week 11 in 2024), it isn't a fixed week number
      // The FULL regular-season schedule -- completed AND upcoming, chronologically ordered by
      // `wk` -- not completed-games-only like the mockup-era shape. A bye week is never a game
      // object at all (CFBD's /games endpoint simply has no entry for that team that week), so a
      // bye just shows up as a gap in the `wk` sequence (e.g. ...5, 7... with no 6) -- nothing
      // else in this schema needs to represent it explicitly. Consumers that only want completed
      // games (ResumeTable's "last 6", confRecord()) filter on `res != null` themselves.
      "games": [
        {
          "wk": 7,
          "opp": "Penn State",
          "oppId": "penn-state", // slugify(opp) -- resolves to a real team object via teamById(),
                                  // same convention as nextGame.opponentId below
          "oppConf": "Big Ten",  // opponent's conference (from the same /games response, not re-looked-up) -- lets confRecord() derive an in-conference W-L without fragile opponent-name matching; realignment-safe since it's compared against the team's own CURRENT conf, not stored as a fixed relationship
          "oppRank": 4,          // opponent's rank -- POINT-IN-TIME for a completed game (looked
                                  // up from that week's rankings/2026-wk07.json snapshot, same as
                                  // before -- this is why the snapshot files exist), but CURRENT/
                                  // LATEST rank for an upcoming game (there's no past snapshot for
                                  // a week that hasn't happened yet, so this one field's meaning
                                  // shifts depending on whether `res` is null). null if the
                                  // opponent is/was unranked either way.
          "homeAway": "home",    // "home" | "away" -- is THIS team hosting or visiting
          "when": "2026-10-18T19:00:00Z", // kickoff ISO string, or null if CFBD has no time yet
          "res": "W",            // "W" | "L" | null -- null means not yet played (upcoming game)
          "tag": "quality",      // "quality" | "bad" | "" | null -- null for an upcoming game,
                                  // since quality-win/bad-loss tagging only makes sense once
                                  // there's a result to tag; computed once at derive time for
                                  // completed games, not in the browser
          "awayScore": 10,       // number or null -- null until the game has started
          "homeScore": 45
        }
      ],
      "nextGame": {            // this team's own current-week matchup, from the FULL currentWeek
                                // slate — survives Stage 1 trimming `games` (top-level) down to
                                // the top 6, so every team has this, not just the ones in
                                // "biggest games". See "Game status lifecycle" below for who
                                // writes status/score/period/clock and when.
        "opponent": "Michigan",
        "opponentId": "michigan", // slugify(opponent) -- lets the frontend look up the opponent's
                                // own team object (for its logo, etc.) without re-deriving the id
        "opponentRank": 8,      // null if the opponent is unranked
        "homeAway": "home",     // "home" | "away" — is THIS team hosting or visiting
        "when": "2026-11-29T17:00:00Z",
        "network": "FOX",       // same source as games[].network; null if CFBD has no media entry yet
        "cfbdId": 401628383,    // CFBD's own numeric game id -- Stage 2 narration (task #7) joins
                                // `blurb`/`blurbSource` below against this same id in `games[]`/
                                // `rankedNextGames[]`. The live-score overlay still matches games[]
                                // today via espnTeamMap.json, not by cfbdId -- see "Game status
                                // lifecycle" above.
        "status": "scheduled",  // "scheduled" | "final" as committed here -- see "Game status
                                // lifecycle" above for why "in_progress" never appears in this file
        "awayScore": null,      // null until the game has started
        "homeScore": null,
        "period": null,         // always null as committed here -- see "Game status lifecycle" above
        "clock": null,          // always null as committed here -- see "Game status lifecycle" above
        "blurb": "Ohio State hosts Michigan...", // Stage 2 output -- the SAME blurb as this game's
                                // entry in `games[]` (if it made the marquee 6) or `rankedNextGames[]`
                                // (if it didn't, but either side is ranked); null if neither team in
                                // this game is currently ranked. Read by MyTeamsSection.jsx
                                // ("Your Teams") to show an analysis line under a pinned team's
                                // next game -- renders nothing when this is null, not an empty line.
        "blurbSource": null     // "llm" | "fallback" | null (null pairs with blurb: null above)
      },                        // null (not present as an object) if this team has no game in
                                // currentWeek's slate — bye week, or no games left on the schedule
      "bubbleNote": {           // present ONLY for the 4 teams currently on the playoff bubble
                                // (seeds 13-16, per computeField()) -- a "current state" fact like
                                // `nextGame`, not a historical per-week series, so a past-week
                                // time-travel view won't have this for whoever was on the bubble
                                // then. null for every other team.
        "seed": 13,             // 13-16, by bubble position -- NOT the same as raw poll rank,
                                // since a conference-champion bye can absorb a higher-ranked team
                                // out of the at-large pool
        "spotsFromField": 1,    // seed - 12; 1 = just missed the field, 4 = furthest out
        "movedUp": 2,           // rank spots gained since last week (negative = fell back)
        "trendScore": 0.45,     // same signal as predictions[].score, for Stage 1 tuning
        "nextOpponentRank": 23, // this team's next opponent's rank, or null if unranked/unknown
        "blurb": "...",         // Stage 2 output
        "blurbSource": "llm"    // "llm" | "fallback"
      }
    }
  },

  // The FULL current-week slate (~90-100 games) -- written once by the fetch script and never
  // trimmed. `games` below is a pure SUBSET of this array (the top 6 by stakesScore), not an
  // independently-fetched list -- Conference Tracker pages read allGames directly so a
  // conference's schedule section shows every one of its games this week, not just whichever made
  // the sitewide marquee panel. Entries here only ever get an LLM/fallback blurb if Stage 1 also
  // selected them into `games` (see that array's own comment) -- narrating the full weekly slate
  // for every conference would meaningfully multiply Claude calls for text that mostly restates
  // what's already on the card (rank, record, spread), so non-marquee entries keep
  // `stakesScore`/`blurb`/`blurbSource` at their fetch-time null/unset values forever.
  //
  // CONSUMED BY aink-gameday (github.com/mattt-lab/aink-gameday), which reads this file from raw
  // GitHub: allGames[].cfbdId (joined to ESPN event ids), when, network, away/home, awayRank/homeRank,
  // spread, meta.currentWeek, teams[id].name, and stakesScore via games[]/rankedNextGames[] (by
  // cfbdId). Check that project when renaming or changing any of these fields.
  "allGames": [
    {
      "id": "2026-wk12-osu-mich",
      "cfbdId": 401628383,          // CFBD's own numeric game id (== ESPN event id) -- joined against by aink-gameday, see above
      "away": "ohio-state", "awayRank": 1,
      "home": "michigan", "homeRank": 8,
      "when": "2026-11-29T17:00:00Z",
      "spread": "Ohio State -6.5",
      "ou": 44.5,
      "network": "FOX",              // TV network or streaming outlet from CFBD's /games/media endpoint; null if CFBD has no media entry yet (common for games far in advance)
      "rivalry": true,               // from data/rivalries.json
      "neutral": false,              // CFBD neutralSite -- bowls are neutral (UI says "vs"); CFP first-round games are on campus
      "bowl": null,                  // postseason only: CFBD's game notes, e.g. "Valero Alamo Bowl"; null in the regular season
      "status": "scheduled",         // "scheduled" | "final" as committed here -- see "Game status lifecycle" below ("in_progress" is client-side-only; covers this entry too if it's also surfaced by rankedGamesThisWeek() into the full-slate table, not just games[]'s marquee subset)
      "awayScore": null, "homeScore": null,  // null until the game has started
      "period": null, "clock": null, // always null as committed here -- see "Game status lifecycle" below
      "stakesScore": null,           // Stage 1 output IF this game was selected into `games` below -- null otherwise
      "blurb": null,
      "blurbSource": null
    }
  ],

  // This week's "biggest games" marquee panel -- the top 6 of `allGames` above by stakesScore,
  // populated by Stage 1 (scoring, task #6) and Stage 2 (narration, task #7). Same per-game shape
  // as allGames, just narrated. The frontend just renders what's here, no client-side scoring.
  "games": [
    {
      "id": "2026-wk12-osu-mich",
      "cfbdId": 401628383,
      "away": "ohio-state", "awayRank": 1,
      "home": "michigan", "homeRank": 8,
      "when": "2026-11-29T17:00:00Z",
      "spread": "Ohio State -6.5",
      "ou": 44.5,
      "network": "FOX",
      "rivalry": true,
      "status": "scheduled",
      "awayScore": null, "homeScore": null,
      "period": null, "clock": null,
      "stakesScore": 9.1,            // Stage 1 output, for debugging/tuning — not rendered directly
      "blurb": "The Game. A Michigan win puts real pressure on the committee's #1 seed.",
      "blurbSource": "llm"           // "llm" | "fallback" | "manual" — which path produced `blurb` ("manual" only appears in current.sample.json, for the hand-written mockup-era blurbs)
    }
  ],

  // Every OTHER game this week (beyond the 6 in `games` above) that still involves at least one
  // currently-ranked Top 25 team, narrated the same way as `games` -- lets "Your Teams" show a
  // real analysis blurb for a pinned team's next game even when it wasn't stakes-y enough for the
  // marquee cut, without narrating the full ~90-100 game slate (the same cost tradeoff `allGames`'
  // comment above already explains). Deduped against `games` by `id`: a game that already made the
  // marquee never appears here too. Same per-game shape as `games`/`allGames`; not rendered as its
  // own panel anywhere -- Stage 2 (narration) propagates each entry's blurb onto BOTH teams'
  // `teams[id].nextGame.blurb` (joined by `cfbdId`), which is the shape MyTeamsSection.jsx actually
  // reads. A team whose next game isn't in `games` OR `rankedNextGames` (neither side ranked) keeps
  // `nextGame.blurb: null` -- the frontend renders nothing for that row, not an empty string.
  "rankedNextGames": [
    {
      "id": "2026-wk12-iowa-state-iowa",
      "cfbdId": 401856788,
      "away": "iowa-state", "awayRank": null,
      "home": "iowa", "homeRank": 21,
      "when": "2026-09-12T23:30:00Z",
      "spread": "Iowa -14",
      "ou": 41.5,
      "network": "NBC",
      "rivalry": true,
      "status": "scheduled",
      "awayScore": null, "homeScore": null,
      "period": null, "clock": null,
      "stakesScore": 4.3,
      "blurb": "Iowa is a 14-point home favorite over rival Iowa State...",
      "blurbSource": "llm"
    }
  ],

  // This week's scored + narrated team storylines (the "Current trends and insights" panel).
  "predictions": [
    {
      "teamId": "vanderbilt",
      "score": 7.4,
      "blurb": "Vanderbilt is this week's fastest riser...",
      "blurbSource": "llm"
    }
  ],

  // Playoff Watch's "Path scenarios" panel -- real, computed candidates for what could reshape
  // the 12-team field, replacing what used to be hand-written mockup-era copy. Two `type`s, with
  // different fact fields (both share id/score/blurb/blurbSource):
  "fieldStorylines": [
    {
      "id": "conf-race-big-ten",
      "type": "conf-race-gap",       // how tight a conference's auto-bid race is
      "conf": "Big Ten",
      "leaderId": "ohio-state", "leaderRank": 1,
      "chaserId": "oregon", "chaserRank": 2,
      "gap": 1,                      // chaserRank - leaderRank; smaller = tighter race
      "score": 9,                    // Stage 1 selection score, max(0, 10 - gap)
      "blurb": "...", "blurbSource": "llm"
    },
    {
      "id": "matchup-2026-wk1-lsu-clemson",
      "type": "bye-line-matchup",    // or "bubble-line-matchup" -- an upcoming game between two
                                      // teams in the same playoff-contention band (both current
                                      // bye seeds, or both current bubble seeds)
      "gameId": "2026-wk1-lsu-clemson",
      "awayId": "lsu", "awayRank": 13,
      "homeId": "clemson", "homeRank": 15,
      "score": 7,                    // 9 for bye-line, 7 for bubble-line (rarer/higher-stakes)
      "blurb": "...", "blurbSource": "llm"
    }
  ]
}
```

## `data/rankings/2026-wkNN.json`

Raw per-week snapshot, written once by the fetch script and never overwritten. Same `polls` shape
as one entry of `rankingsByWeek` above:

```jsonc
{
  "week": 9,
  "fetchedAt": "2026-10-28T13:02:00Z",
  "polls": {
    "ap": ["georgia", "ohio-state", "..."],
    "coaches": ["..."],
    "cfp": [],                              // empty before the committee's first reveal
    "primary": ["georgia", "ohio-state", "..."],  // CFP -> Coaches -> AP fallback, resolved once here
    "primarySource": "coaches"
  }
}
```

## `data/ratings/2026-wkNN.json`

Per-week computer-ratings snapshot, written once by the fetch script (right after the Elo fetch)
and never overwritten — same append-only convention as `data/rankings/*.json` above. Each of
`sp`/`fpi`/`elo` maps team id → integer rank (1 = best), straight from the maps the fetch script
already builds for `teams[id].sp`/`fpi`/`elo` — zero extra API calls.

**Why it exists:** unlike `/rankings`, CFBD's `/ratings/sp|fpi|elo` endpoints have **no `week`
parameter** (verified against the live OpenAPI spec) — they only return the current season-to-date
snapshot, so past weeks' computer ranks can never be backfilled the way poll history can. The only
way to have them later is to capture them forward, week by week, which is what these files do.

**No UI consumes this yet.** It's accumulating raw material for a future poll-vs-computers
differential-trend chart, which becomes worthwhile once ~4+ weeks of history exist.

```jsonc
{
  "week": 9,
  "fetchedAt": "2026-10-28T13:02:00Z",
  "sp":  { "ohio-state": 1, "georgia": 2, "...": 3 },   // SP+ rank per team id (1 = best)
  "fpi": { "ohio-state": 2, "georgia": 1, "...": 3 },   // FPI rank (derived by sorting the raw rating -- see the fetch script's TODO)
  "elo": { "ohio-state": 1, "georgia": 3, "...": 2 }    // Elo rank (derived the same way)
}
```

## `data/rivalries.json`

Static, hand-maintained, versioned in the repo — not derived from any API (same pattern as the
SR-520 speed-limit constant). Team ids reference the same `slugify(name)` convention as `teams`
above.

```jsonc
[
  { "a": "ohio-state", "b": "michigan", "name": "The Game" },
  { "a": "texas", "b": "oklahoma", "name": "Red River Rivalry" }
]
```

## `public/logos/*.png`

Static assets, same-origin team logo images -- `public/logos/{id}.png` (light/default) plus a
`public/logos/{id}-dark.png` variant for dark-mode display, keyed by the same `slugify(name)` team
id used everywhere else. Fetched by a separate, manually-triggered script,
`scripts/fetch-team-logos.mjs`, run via the `fetch-team-logos.yml` GitHub Actions workflow's
`workflow_dispatch` trigger -- **not** on any automatic schedule, and **not** part of
`fetch-cfb-data.mjs`'s regular daily pipeline run. This keeps it off the CollegeFootballData.com
API call budget on an ongoing basis: it's a one-off backfill, re-run by hand only when new logos
are needed, not a recurring cost like the daily fetch. `teams[id].hasLogo` above is just a plain
filesystem existence check for `public/logos/{id}.png` -- it's `true` regardless of whether that
file arrived today or was fetched months ago.

## Team id convention

`slugify(name)`: NFD-normalize and strip combining diacritics first (so `"San José State"` →
`"san-jose-state"`, not `"san-jos-state"` — confirmed live, that's a real FBS team), then
lowercase and replace runs of non-alphanumeric characters with a single hyphen, trimming leading/
trailing hyphens. E.g. `"Texas A&M"` → `"texas-a-m"`, `"Ohio State"` → `"ohio-state"`. Every file
in `data/` that references a team uses this id, never the display name, so a mid-season name/
branding change doesn't break joins.

## Who populates what

| Field | Populated by |
|---|---|
| `meta`, `rankingsByWeek`, `teams` (except `games[].tag`/`oppConf`) | fetch script (task #5) |
| `allGames` (full weekly slate) | fetch script (task #5) -- `games` is a Stage 1-derived subset, not independently fetched |
| `teams[].games[]` (full array, completed + upcoming, daily) | fetch script, rebuilt from scratch each run -- `oppConf` from that same `/games` response's `awayConference`/`homeConference`; `tag`/`res` computed for completed games using that week's `rankings/wkNN.json` snapshot for the opponent's point-in-time rank, and left `null` for upcoming games |
| `games[].stakesScore`, `rankedNextGames`, `predictions[].score`, `fieldStorylines`, `teams[].bubbleNote` (minus `blurb`/`blurbSource`) | Stage 1 scoring (task #6) -- also where `games` and `rankedNextGames` are both derived from `allGames` |
| `games[].blurb`, `rankedNextGames[].blurb`, `teams[].nextGame.blurb`, `predictions[].blurb`, `fieldStorylines[].blurb`, `teams[].bubbleNote.blurb`, all `blurbSource` fields | Stage 2 narration (task #7), with a deterministic-line fallback on failure -- status-aware: a pregame preview for scheduled games, a postgame recap for final ones. `teams[].nextGame.blurb` is copied from whichever of `games[]`/`rankedNextGames[]` matches that team's next game by `cfbdId`, not narrated a second time |
| `games[]`/`allGames[].cfbdId`/`status`/`awayScore`/`homeScore`, `teams[].nextGame.cfbdId`/`status`/`awayScore`/`homeScore` | fetch script (`"scheduled"`/`"final"` only, from `/games`) -- see "Game status lifecycle" above |
| `games[]`'s `status`/`period`/`clock`/`awayScore`/`homeScore` as actually RENDERED on the homepage marquee, while a game is live | `src/utils/useLiveScores.js`, client-side only, from ESPN's public scoreboard -- never written to `data/current.json`; see "Game status lifecycle" above |

## Pick 'em snapshots (`data/pickem-snapshots/`)

A frozen record of what the Top 25 Pick 'em page projected for a week, so it can be checked against
the poll that actually came out. **Not** written by the pipeline -- taken by hand once a slate is
decided: `node scripts/snapshot-pickem.mjs [--force] [--require-complete]` writes
`{season}-wk{NN}.json` (refuses to overwrite without `--force`; `--require-complete` writes nothing
if any ranked team's game isn't final). `current.json` rolls to next week's slate, so the pre-game
lines and final scores here can't be recovered later.

- `currentOrder` / `projectedOrder` -- the poll the week started with and the model's re-sort, with
  every ranked team's real result as its "pick" (same code as the page: `src/utils/pickemModel.js`).
- `teams[]` -- per ranked team: ranks, `move`, `outcome`, the model `inputs`, and `game` with the
  score, `spread`, `overUnder`, `expectedMargin` (+ = favored by that many), `surprise`
  (`margin - expectedMargin`; + = beat the line), `coveredSpread`, `upsetWin`/`upsetLoss`, and
  `resultSource` (`cfbd`, or `espn` when the committed data hadn't marked the game final yet).
- `games[]` -- the whole slate with lines and results (unranked teams too -- how newcomers crash the
  poll). Lines come from CFBD, parsed by `src/utils/spread.js`.
- `complete` / `notFinal` -- whether every ranked team's game was final when it was taken.

`node scripts/review-pickem.mjs [--week N] [--write]` compares a snapshot with the next week's poll
(`data/rankings/{season}-wk{N+1}.json`): projected vs actual order against a "leave the poll alone"
baseline, and how each result compared with its line vs how the poll moved. Exits 3 if that poll
isn't in the data yet. The model only re-sorts the 25 already ranked, so exits and newcomers are
reported separately, not scored as rank error.
