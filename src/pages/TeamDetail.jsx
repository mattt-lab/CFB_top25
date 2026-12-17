import { useParams, useNavigate, useLocation, Navigate } from 'react-router-dom';
import {
  teamById, WEEK_IDX_MAX, trendOf, playoffOddsFor, nattyOddsFor, americanOdds,
  rankAt, primaryLabel, PRIMARY_SOURCE_BY_WEEK, dirFor, arrowGlyph, computerRatingNote, nextGameParts,
  gameStatusBadge, confByRouteSlug, confSlugFor, IS_POSTSEASON,
} from '../data/teams.js';
import { useLiveScores, toPseudoGame } from '../utils/useLiveScores.js';
import { downloadShareCard } from '../utils/shareCard.js';
import TeamLadder from '../components/TeamLadder.jsx';
import TeamMark from '../components/TeamMark.jsx';
import Gauge from '../components/Gauge.jsx';
import RankingChart from '../components/RankingChart.jsx';
import DeltaRows from '../components/DeltaRows.jsx';
import ResumeTable from '../components/ResumeTable.jsx';
import ComparePanel from '../components/ComparePanel.jsx';
import SeasonSchedule from '../components/SeasonSchedule.jsx';
import PinButton from '../components/PinButton.jsx';
import { fieldStatus } from '../data/playoffField.js';

export default function TeamDetail() {
  const { teamId } = useParams();
  const navigate = useNavigate();
  const location = useLocation();

  const team = teamById(teamId);
  // useLiveScores must run unconditionally (rules of hooks) even though `team` can be null for a
  // bad :teamId -- an empty pseudoGames array is a no-op fetch-skip, not a crash (see its guard).
  const pseudoGame = team ? toPseudoGame(team.id, team.nextGame) : null;
  const liveNext = useLiveScores(pseudoGame ? [pseudoGame] : []);
  if (!team) return <Navigate to="/" replace />;

  // A bare `from: 'conference'` flag wouldn't be enough to build a back link -- resolving through
  // confByRouteSlug() (rather than also stashing a redundant name string in every row's state)
  // means a stale bookmark or manually-crafted URL with a bad/missing confSlug just falls through
  // to the top25 default below, instead of rendering a broken link.
  const stateConf = location.state?.from === 'conference' ? confByRouteSlug(location.state?.confSlug) : null;
  const cameFrom = location.state?.from === 'playoff' ? 'playoff' : stateConf ? 'conference' : 'top25';
  const backLabel = cameFrom === 'playoff' ? '← Back to Playoff Watch'
    : cameFrom === 'conference' ? `← Back to ${stateConf}` : '← Back to Top 25 Tracker';
  const backPath = cameFrom === 'playoff' ? '/playoff-watch'
    : cameFrom === 'conference' ? `/conference/${confSlugFor(stateConf)}` : '/';

  // cfpRank is the resolved PRIMARY rank (CFP once the committee exists, else Coaches, else AP —
  // see docs/data-schema.md) -- never the raw team.cfp[] array, which is null pre-committee.
  const rank = team.cfpRank;
  const sourceLabel = primaryLabel(PRIMARY_SOURCE_BY_WEEK[WEEK_IDX_MAX]);
  // deltaAt() null-coerces a missing rank to 0, which is fine for every OTHER caller (they only
  // ever iterate teams already known ranked that week -- see ConferenceStandingsTable.jsx) but not
  // here: TeamDetail renders whichever team the URL names, ranked or not. Mirror that table's guard
  // -- only show a delta when both this week and last week resolved to a real rank, else a team
  // that just fell out of (or into) the poll would render a false "improved/dropped 24" arrow.
  const prevRank = WEEK_IDX_MAX > 0 ? rankAt(team.id, WEEK_IDX_MAX - 1) : null;
  const hasTrend = rank != null && prevRank != null;
  const rankDelta = hasTrend ? prevRank - rank : 0;
  const rankDeltaDir = hasTrend ? dirFor(rankDelta) : 'flat';
  // The big featured number above is already whichever poll is primary (sourceLabel) -- showing
  // that same poll again in the stat grid below would be redundant. Show the OTHER human poll
  // instead: Coaches when AP is featured, AP when Coaches (or CFP, once the committee exists) is
  // featured -- never the poll already shown as the giant rank.
  const showCoachesInGrid = sourceLabel === 'AP Poll';
  const apTrend = trendOf(team.ap);
  const coachesTrend = trendOf(team.coaches);
  // Unranked teams (fell out of the poll, or never ranked) have rank === null -- the odds
  // formulas assume a real rank, so skip them rather than let `null` silently coerce to 0 and
  // produce a nonsense near-100% "playoff odds" for a team that isn't even ranked.
  const po = rank != null ? playoffOddsFor(rank, team.record, team.sp) : null;
  const no = rank != null ? nattyOddsFor(rank, team.record, team.sp, team.fpi) : null;
  // Once Selection Day has set the field, "make the field" is a fact, not odds.
  const fs = fieldStatus(team.id);
  const currentWeekNumber = WEEK_IDX_MAX + 1;
  const {
    opponent: nextOpponent, vsAt: nextVsAt, opponentTeam: nextOpponentTeam,
    opponentRank: nextOpponentRank, opponentName: nextOpponentName,
    kickoff: nextKickoff, homeAway: nextHomeAway,
    status: nextStatus, awayScore: nextAwayScore, homeScore: nextHomeScore, period: nextPeriod, clock: nextClock,
  } = nextGameParts(team.nextGame ? { ...team.nextGame, ...(liveNext[team.id] ?? {}) } : null);
  const nextBadge = gameStatusBadge(nextStatus, nextPeriod, nextClock);
  const myScore = nextHomeAway === 'home' ? nextHomeScore : nextAwayScore;
  const theirScore = nextHomeAway === 'home' ? nextAwayScore : nextHomeScore;

  return (
    <div>
      <button type="button" className="back-link" onClick={() => navigate(backPath)}>{backLabel}</button>

      <section className="hero-grid">
        <div className="card">
          <div className="team-row">
            {team.hasLogo && (
              <picture>
                <source media="(prefers-color-scheme: dark)" srcSet={`${import.meta.env.BASE_URL}logos/${team.id}-dark.png`} />
                <img src={`${import.meta.env.BASE_URL}logos/${team.id}.png`} alt="" className="team-logo" width={56} height={56} />
              </picture>
            )}
            <div>
              <div className="team-name">{team.name}</div>
              <div className="team-conf">{team.conf}</div>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 4 }}>
              {/* Same bare star icon as "Your Teams"/the marquee cards and the Top 25 table --
                  one consistent pin spot across the site, top-right of whatever card it's on,
                  rather than this page's own separate "Pin team" text button further down. */}
              <PinButton teamId={team.id} />
              <div style={{ textAlign: 'right' }}>
                <div className="eyebrow-lbl">Record</div>
                <div className="tabnum" style={{ fontSize: 20, fontWeight: 800 }}>{team.record}</div>
              </div>
            </div>
          </div>
          <div className="rank-block">
            <div>
              <div className={`delta-badge ${rankDeltaDir}`}>
                {!hasTrend ? '—' : rankDeltaDir === 'flat' ? 'No change' : `${arrowGlyph(rankDelta)} ${Math.abs(rankDelta)} this week`}
              </div>
            </div>
            <div className="rank-figure tabnum">{rank ?? '—'}</div>
            <div className="eyebrow-lbl" style={{ marginBottom: 12 }}>{sourceLabel.toUpperCase()}&nbsp;RANK</div>
          </div>
          <div className="stat-grid">
            {showCoachesInGrid ? (
              <div className="stat">
                <div className="lbl">Coaches Poll</div>
                <div className="val tabnum">{team.coaches[WEEK_IDX_MAX] != null ? `#${team.coaches[WEEK_IDX_MAX]}` : '—'}</div>
                <div className="sub">
                  {coachesTrend.dir === 'flat' ? 'No change' : `${coachesTrend.dir === 'up' ? '▲' : '▼'}${coachesTrend.diff} vs last wk`}
                </div>
              </div>
            ) : (
              <div className="stat">
                <div className="lbl">AP Poll</div>
                <div className="val tabnum">{team.ap[WEEK_IDX_MAX] != null ? `#${team.ap[WEEK_IDX_MAX]}` : '—'}</div>
                <div className="sub">
                  {apTrend.dir === 'flat' ? 'No change' : `${apTrend.dir === 'up' ? '▲' : '▼'}${apTrend.diff} vs last wk`}
                </div>
              </div>
            )}
            <div className="stat">
              <div className="lbl">SP+ Rank</div>
              <div className="val tabnum">{team.sp != null ? `#${team.sp}` : '—'}</div>
              <div className="sub">{computerRatingNote(team.sp, rank, sourceLabel)}</div>
            </div>
            <div className="stat">
              <div className="lbl">FPI Rank</div>
              <div className="val tabnum">{team.fpi != null ? `#${team.fpi}` : '—'}</div>
              <div className="sub">{computerRatingNote(team.fpi, rank, sourceLabel)}</div>
            </div>
          </div>
          <div style={{ marginTop: 14 }}>
            <div className="eyebrow-lbl">Next Game</div>
            <div style={{ fontSize: 13.5, marginTop: 4 }}>
              {nextOpponent ? (
                <>
                  <b>
                    {nextVsAt} <span className="team-inline">
                      {nextOpponentRank != null && `#${nextOpponentRank} `}
                      {nextOpponentTeam && <TeamMark team={nextOpponentTeam} />}
                      {nextOpponentName}
                    </span>
                  </b>
                  {nextBadge.text ? (
                    <span className={`badge-status${nextBadge.live ? ' badge-live' : ' badge-final'}`} style={{ marginLeft: 8 }}>
                      {nextBadge.live && <span className="pulse-dot" aria-hidden="true" />}
                      {myScore != null && theirScore != null ? `${myScore}–${theirScore} · ` : ''}{nextBadge.text}
                    </span>
                  ) : (
                    nextKickoff && <span style={{ color: 'var(--ink-2)' }}> · {nextKickoff}</span>
                  )}
                </>
              ) : (
                <span style={{ color: 'var(--ink-2)' }}>{IS_POSTSEASON ? 'No game scheduled yet' : 'Bye week'}</span>
              )}
            </div>
          </div>
          <div style={{ marginTop: 14, display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button
              type="button"
              className="toggle-btn"
              onClick={() => { downloadShareCard(team).catch((err) => console.error('Failed to generate share card', err)); }}
            >
              ⬇ Download share card
            </button>
          </div>
        </div>

        <div className="card gauge-card">
          {fs ? (
            <>
              <div className="two-gauges">
                <Gauge
                  pct={fs.inField ? 100 : 0}
                  color="var(--accent)"
                  valueLabel={fs.inField ? `Seed ${fs.seed}` : 'Out'}
                  caption={fs.inField ? 'In the 12-team field' : 'Missed the 12-team field'}
                />
                {fs.inField && no != null && (
                  <Gauge pct={no} color="var(--series-cfp)" valueLabel={`${no.toFixed(1)}%`} caption="Win the national title" />
                )}
              </div>
              <div className="gauge-note">
                {!fs.inField
                  ? `The 12-team field is set, and ${team.name} isn't in it.`
                  : no != null
                    ? `Title odds ≈ ${americanOdds(no)} american, blended from rank + record + SP+/FPI.`
                    : `In the field on an automatic bid — title odds need a rank to estimate from.`}
              </div>
            </>
          ) : rank == null ? (
            <p style={{ fontSize: 13, color: 'var(--ink-2)', textAlign: 'center' }}>
              {team.name} isn't currently ranked — odds need a rank to estimate from.
            </p>
          ) : (
            <>
              <div className="two-gauges">
                <Gauge pct={po} color="var(--accent)" valueLabel={`${po}%`} caption="Make the 12-team field" />
                <Gauge pct={no} color="var(--series-cfp)" valueLabel={`${no.toFixed(1)}%`} caption="Win the national title" />
              </div>
              <div className="gauge-note">
                Title odds ≈ {americanOdds(no)} american, blended from rank + record + SP+/FPI.{' '}
                {po >= 75 ? `Comfortably in the field as of Week ${currentWeekNumber}.` : po >= 40 ? "Control it and they're in." : 'Needs help to sneak in.'}
              </div>
            </>
          )}
        </div>
      </section>

      {/* Below the hero, not above it -- a fresh navigation lands scrolled to the very top (see
          Layout.jsx), so the tapped team's own identity/rank/record needs to be the first thing
          visible. Above the hero, this ribbon of OTHER teams read as "you got sent to a team
          picker instead of the team you tapped," confirmed live as a real complaint. */}
      <TeamLadder currentId={team.id} />

      <RankingChart team={team} />

      <div className="grid2">
        <section className="card">
          <div className="panel-title">
            <div>
              <h2>{sourceLabel} vs. the computers</h2>
              <p>Rank differential — positive means a model rates the team better than the poll does.</p>
            </div>
          </div>
          <DeltaRows team={team} />
        </section>

        <section className="card">
          <div className="panel-title">
            <div>
              <h2>Resume — last 6 games</h2>
              <p>Result and how much it moved the case.</p>
            </div>
          </div>
          <ResumeTable team={team} />
        </section>
      </div>

      <ComparePanel team={team} />

      <SeasonSchedule team={team} />
    </div>
  );
}
