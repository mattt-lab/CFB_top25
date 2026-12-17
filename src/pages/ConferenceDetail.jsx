import { useParams, Navigate, Link } from 'react-router-dom';
import {
  confByRouteSlug, confRaceInfo, gamesInConf, games, fieldStorylines,
  gameStatusBadge, formatKickoff, WEEK_IDX_MAX, IS_POSTSEASON, matchupWord,
} from '../data/teams.js';
import { playoffField } from '../data/playoffField.js';
import { useLiveScores } from '../utils/useLiveScores.js';
import ConferenceStandingsTable from '../components/ConferenceStandingsTable.jsx';
import TeamMark from '../components/TeamMark.jsx';

// Deterministic fallback for the auto-bid race line, matching the same sentence shape
// narrate.mjs's fallbackFieldStorylineBlurb uses server-side -- used when this conference's
// conf-race-gap storyline got cut by the sitewide top-4 cap on fieldStorylines (confirmed live:
// happens whenever a conference's leader/chaser gap is >=10, independent of the cap itself).
function raceLine(conf, race) {
  if (!race) return `No ${conf} teams currently ranked.`;
  const { leader, chaser, gap } = race;
  if (!chaser) return `${leader.team.name} is the only ranked ${conf} team.`;
  return `#${leader.rank} ${leader.team.name} leads #${chaser.rank} ${chaser.team.name} by `
    + `${gap} spot${gap === 1 ? '' : 's'} for the auto-bid.`;
}

// Once the committee has set the field, the auto-bid race is over -- say who won it instead.
function championLine(conf, field) {
  const champ = field.champsByConf[conf];
  if (!champ) return `The 12-team field is set, and no ${conf} team got an automatic bid.`;
  return `${champ.team.name} won the ${conf} title and the conference's automatic bid to the playoff.`;
}

// "#7 " before a ranked team; nothing for an unranked one (an auto-bid champion can be unranked).
function RankPrefix({ rank }) {
  return rank ? <span className="rank-prefix">#{rank}</span> : null;
}

export default function ConferenceDetail() {
  const { confSlug } = useParams();
  const conf = confByRouteSlug(confSlug);

  // Computed and hooked BEFORE the `!conf` early return below so useLiveScores (a hook) is always
  // called unconditionally, never skipped for an invalid confSlug -- Rules of Hooks. Safe even
  // when conf is undefined: gamesInConf(undefined) just filters allGames against a conf no real
  // team has, so it's already `[]` by the time useLiveScores sees it.
  const schedule = gamesInConf(conf).slice().sort((a, b) => new Date(a.when) - new Date(b.when));
  // Conference pages previously never wired into the live overlay at all -- they rendered
  // whatever status/score data.json had baked in at build time, so a game already FINAL on This
  // Week/Full Slate could still read "scheduled" here for the rest of the day. Same
  // useLiveScores(schedule) + per-game merge pattern UpNext.jsx and Pickem.jsx already use.
  const liveOverlay = useLiveScores(schedule);

  if (!conf) return <Navigate to="/conferences" replace />;

  const race = confRaceInfo(conf, WEEK_IDX_MAX);
  const storyline = fieldStorylines.find((s) => s.type === 'conf-race-gap' && s.conf === conf);

  // Marquee games (games[]) already have an LLM/fallback blurb from the normal pipeline -- reuse
  // it here rather than leaving a blank line, for exactly the games a visitor is most likely to
  // recognize. Every other game in the conference's full slate intentionally gets no blurb (see
  // the live-score architecture plan: narrating everyone's full weekly schedule would meaningfully
  // multiply Claude calls for a once-daily job, for text that mostly restates what the card already
  // shows).
  const marqueeBlurbByCfbdId = new Map(games.map((g) => [g.cfbdId, g.blurb]));
  const liveSchedule = schedule.map((g) => ({ ...g, ...(liveOverlay[g.id] ?? {}) }));

  const { field, final } = playoffField(WEEK_IDX_MAX);
  // Seed numbers only exist for the real bracket; the projection's are re-derived every week.
  const seedOf = new Map(final ? final.seeds.map((id, i) => [id, i + 1]) : []);
  const seedText = (o) => (seedOf.has(o.id) ? `seed ${seedOf.get(o.id)}, ` : '');
  const inField = {
    byes: field.byes.filter((o) => o.team.conf === conf),
    seeds5to12: field.seeds5to12.filter((o) => o.team.conf === conf),
    bubble: field.bubble.filter((o) => o.team.conf === conf),
  };
  const fieldCount = inField.byes.length + inField.seeds5to12.length + inField.bubble.length;

  return (
    <div>
      <div className="page-title">
        <div className="eyebrow">Conference Tracker</div>
        <h1>{conf}</h1>
        <p>
          {final
            ? 'Standings, bowl and playoff games, and who made the 12-team field.'
            : "Standings, this week's full schedule, and the auto-bid race, all in one place."}
        </p>
      </div>

      <p style={{ fontSize: 13.5, color: 'var(--ink-2)', margin: '0 0 20px' }}>
        {final ? championLine(conf, field) : (storyline?.blurb || raceLine(conf, race))}
      </p>

      <div className="bracket-label">{IS_POSTSEASON ? `${conf} bowl and playoff games` : `This week's ${conf} games`}</div>
      {liveSchedule.length ? (
        <div className="games-grid">
          {liveSchedule.map((g) => {
            const badge = gameStatusBadge(g.status, g.period, g.clock);
            const decided = g.status === 'in_progress' || g.status === 'final';
            const blurb = marqueeBlurbByCfbdId.get(g.cfbdId);
            return (
              <div className="game-card" key={g.id}>
                <div className="game-meta">
                  {badge.text ? (
                    <span className={`badge-status${badge.live ? ' badge-live' : ' badge-final'}`}>
                      {badge.live && <span className="pulse-dot" aria-hidden="true" />}
                      {/* Live: just the quarter/clock, no "LIVE" text -- same as the marquee cards
                          and GameSlateTable's kickoff column (Up Next / Full Slate). */}
                      {badge.live ? badge.detail : badge.text}
                    </span>
                  ) : (
                    formatKickoff(g.when, true)
                  )}
                  {/* Network dropped once a game is final (badge.text && !badge.live) -- the
                      outlet it aired on stops being useful info next to a decided result. Space-
                      separated once live ("Q4 4:00 FOX", no middot), matching GameSlateTable; the
                      dot stays for the scheduled case ("SAT 6:30 PM · ABC"). */}
                  {(!badge.text || badge.live) && g.network && <span>{badge.live ? ' ' : ' · '}{g.network}</span>}
                  {g.rivalry && <span className="tag rivalry" style={{ marginLeft: 8 }}>Rivalry</span>}
                </div>
                {g.bowl && <div className="game-meta" style={{ marginTop: 2 }}>{g.bowl}</div>}
                <div className="game-teams">
                  <Link className="game-team" to={`/team/${g.away}`}>
                    <span className="team-inline">
                      {g.awayRank != null && <span className="r">#{g.awayRank}</span>}
                      {g.awayTeam && <TeamMark team={g.awayTeam} />}
                      {g.awayTeam?.name ?? g.away}
                    </span>
                    {g.awayTeam?.record && (
                      <span style={{ color: 'var(--muted)', fontWeight: 400, fontSize: 12 }}> ({g.awayTeam.record})</span>
                    )}
                  </Link>
                  <div className="game-at">{matchupWord(g)}</div>
                  <Link className="game-team" to={`/team/${g.home}`}>
                    <span className="team-inline">
                      {g.homeRank != null && <span className="r">#{g.homeRank}</span>}
                      {g.homeTeam && <TeamMark team={g.homeTeam} />}
                      {g.homeTeam?.name ?? g.home}
                    </span>
                    {g.homeTeam?.record && (
                      <span style={{ color: 'var(--muted)', fontWeight: 400, fontSize: 12 }}> ({g.homeTeam.record})</span>
                    )}
                  </Link>
                </div>
                <div className="game-line">
                  {decided ? (
                    <span className="score">
                      {g.awayTeam?.name ?? g.away} {g.awayScore} – {g.homeTeam?.name ?? g.home} {g.homeScore}
                    </span>
                  ) : (
                    <>
                      {g.spread && <span className="spread">{g.spread}</span>}
                      {g.ou != null && <span style={{ color: 'var(--muted)' }}>O/U {g.ou}</span>}
                    </>
                  )}
                </div>
                {blurb && <div className="game-impl">{blurb}</div>}
              </div>
            );
          })}
        </div>
      ) : (
        <p style={{ fontSize: 13, color: 'var(--ink-2)' }}>
          {IS_POSTSEASON ? `No ${conf} bowl or playoff games in the next few days.` : `No ${conf} games on the schedule this week.`}
        </p>
      )}

      <div className="bracket-label">Standings</div>
      <ConferenceStandingsTable conf={conf} />

      <section className="card" style={{ marginTop: 22 }}>
        <div className="panel-title">
          <div>
            <h2>{final ? '12-team field' : 'Projected 12-team field'}</h2>
            <p>{final ? `As the committee set it on Selection Day (${final.setOn}).` : 'If the playoff started today.'}</p>
          </div>
        </div>
        {fieldCount ? (
          <ul className="pred-list">
            {inField.byes.map((o) => (
              <li key={o.id}><span className="ic">B</span><Link to={`/team/${o.id}`} state={{ from: 'conference', confSlug }}><RankPrefix rank={o.rank} /><TeamMark team={o.team} />{o.team.name} — {seedText(o)}first-round bye</Link></li>
            ))}
            {inField.seeds5to12.map((o) => (
              <li key={o.id}><span className="ic">F</span><Link to={`/team/${o.id}`} state={{ from: 'conference', confSlug }}><RankPrefix rank={o.rank} /><TeamMark team={o.team} />{o.team.name} — {seedText(o)}{!final ? 'in the field' : seedOf.get(o.id) <= 8 ? 'hosts a first-round game' : 'first-round road game'}</Link></li>
            ))}
            {inField.bubble.map((o) => (
              <li key={o.id}><span className="ic">?</span><Link to={`/team/${o.id}`} state={{ from: 'conference', confSlug }}><RankPrefix rank={o.rank} /><TeamMark team={o.team} />{o.team.name} — {final ? 'among the first four out' : 'on the bubble'}</Link></li>
            ))}
          </ul>
        ) : (
          <p style={{ fontSize: 12.5, color: 'var(--ink-2)', margin: 0 }}>
            {final ? `No ${conf} team made the 12-team field.` : `No ${conf} team currently projects into the 12-team field.`}
          </p>
        )}
      </section>

      <p className="footnote">
        {final
          ? 'Field and seeds as announced by the CFP on Selection Day -- see Playoff Watch for the full bracket and first-round kickoffs.'
          : 'The projected field uses the real CFP seeding rule (top-4 conference champions get byes, a 5th champion auto-bids, the rest fills by rank) -- see Playoff Watch for the full bracket.'}
      </p>
    </div>
  );
}
