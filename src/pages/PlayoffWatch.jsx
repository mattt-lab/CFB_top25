import { Link } from 'react-router-dom';
import {
  WEEK_IDX_MAX, computeField, primaryLabel, PRIMARY_SOURCE_BY_WEEK, fieldStorylines,
  confRaceInfo, confSlugFor, PLAYOFF_PICTURE_IS_EARLY, SEASON, formatKickoff, teamById,
} from '../data/teams.js';
import { FIRST_ROUND_DATES, FINAL_BRACKET, firstRoundGame } from '../data/playoffSchedule.js';
import TeamMark from '../components/TeamMark.jsx';

// "AT TENNESSEE · SAT DEC 19 · 12:00 PM · ABC/ESPN" in the viewer's local time zone (the footer
// says times are local), or just "AT TENNESSEE" when this pair isn't a known real game.
function hostLabel(host, guest) {
  const at = `AT ${host.team.name.toUpperCase()}`;
  const game = firstRoundGame(SEASON, host.id, guest.id);
  if (!game) return at;
  // Always name the date: the first round spans two days, unlike formatKickoff's same-week lists.
  const day = new Date(game.kickoff).toLocaleString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })
    .replace(',', '').toUpperCase();
  const time = formatKickoff(game.kickoff, true, true);
  return `${at} · ${day} · ${time} · ${game.tv}`;
}

function TeamRow({ o, seedNum }) {
  return (
    <Link className="matchup-row" to={`/team/${o.id}`} state={{ from: 'playoff' }}>
      <span className="n tabnum">{seedNum}</span>
      <span className="t"><TeamMark team={o.team} />{o.team.name}</span>
    </Link>
  );
}

// The real field from FINAL_BRACKET, in computeField's shape: { byes, seeds5to12, bubble,
// champsByConf, allTeams }. `rank` is the team's spot in the latest ranking (null if unranked);
// the bubble is the committee's highest-ranked teams left out.
function finalField(final, projected) {
  const rankOf = new Map(projected.allTeams.map((o) => [o.id, o.rank]));
  const entry = (id) => ({ id, team: teamById(id), rank: rankOf.get(id) ?? null });
  const seeds = final.seeds.map(entry);
  const inField = new Set(final.seeds);
  const champsByConf = Object.fromEntries(Object.entries(final.champions).map(([conf, id]) => [conf, entry(id)]));
  return {
    byes: seeds.slice(0, 4),
    seeds5to12: seeds.slice(4, 12),
    bubble: projected.allTeams.filter((o) => !inField.has(o.id)).slice(0, 4),
    champsByConf,
    allTeams: projected.allTeams,
  };
}

export default function PlayoffWatch() {
  const projected = computeField(WEEK_IDX_MAX);
  const final = FINAL_BRACKET[SEASON] ?? null;
  const field = final ? finalField(final, projected) : projected;
  const weekSource = primaryLabel(PRIMARY_SOURCE_BY_WEEK[WEEK_IDX_MAX]);
  const eyebrow = final ? `Final bracket · set ${final.setOn}` : `Week ${WEEK_IDX_MAX + 1} Projection`;

  const confs = Object.keys(field.champsByConf).sort(
    (a, b) => (field.champsByConf[a].rank ?? 99) - (field.champsByConf[b].rank ?? 99)
  );

  const pairs = [[0, 7], [1, 6], [2, 5], [3, 4]];

  return (
    <div>
      <div className="page-title">
        <div className="eyebrow">{eyebrow}</div>
        <h1>Playoff Watch</h1>
        <p>
          {final
            ? 'The 12-team field as the committee set it on Selection Day.'
            : "Who's in, who's got a bye, and who's still fighting for the last spot — if the field were set today."}
        </p>
      </div>

      {/* Same "no committee yet" condition as the footnote at the bottom of this page and the nav
          tab (PLAYOFF_PICTURE_IS_EARLY in teams.js). Once the committee has ranked any week, a
          week without its ranking is just the Sunday-to-Tuesday gap before the next release. */}
      {PLAYOFF_PICTURE_IS_EARLY && (
        <div className="hist-banner">
          <span>
            ⚠ Too early to call — the CFP committee hasn't released a ranking yet, so every
            "champion" and seed below is just whichever team the {weekSource} happens to rank
            highest. Treat this as a rough early-season projection, not a real field.
          </span>
        </div>
      )}
      {!final && !PLAYOFF_PICTURE_IS_EARLY && weekSource !== 'CFP Committee' && (
        <p className="footnote">
          The committee's Week {WEEK_IDX_MAX + 1} ranking comes out Tuesday night. Until then this
          projection uses the {weekSource}, which already counts last weekend's games.
        </p>
      )}

      <div className="bracket-label">{final ? 'Conference champions — automatic bids' : 'Conference championship races'}</div>
      <div className="conf-race-grid">
        {final && confs.map((conf) => {
          const c = field.champsByConf[conf];
          return (
            <Link className="conf-race-card" key={conf} to={`/conference/${confSlugFor(conf)}`}>
              <div className="cf">{conf}</div>
              <div className="ld">{c.rank && <span className="rank-prefix">#{c.rank}</span>}<TeamMark team={c.team} />{c.team.name}</div>
              <div className="nt">
                {`${conf} champion · ${c.team.record}${c.rank ? '' : ' · unranked, in on the auto-bid'}`}
              </div>
            </Link>
          );
        })}
        {!final && confs.map((conf) => {
          const { leader, chaser, gap } = confRaceInfo(conf, WEEK_IDX_MAX);
          return (
            <Link className="conf-race-card" key={conf} to={`/conference/${confSlugFor(conf)}`}>
              <div className="cf">{conf}</div>
              <div className="ld"><span className="rank-prefix">#{leader.rank}</span><TeamMark team={leader.team} />{leader.team.name}</div>
              <div className="nt">
                {chaser
                  ? `Leads #${chaser.rank} ${chaser.team.name} by ${gap} spot${gap === 1 ? '' : 's'} for the auto-bid.`
                  : `${leader.team.name} is the only ranked ${conf} team.`}
              </div>
            </Link>
          );
        })}
      </div>

      {/* Straight seeding (CFP rule since 2025): byes go to the top-4 teams by overall rank, not
          the top-4 conference champions specifically -- a bye seed is only labeled "champ" when
          it actually IS its conference's highest-ranked team; a non-champion (an at-large team,
          or an Independent) landing in the top 4 gets "At-large" instead. See computeField's own
          doc comment in teams.js for the full rule. */}
      <div className="bracket-label">Seeds 1–4 — bye week (top 4 overall)</div>
      <div className="seed-grid">
        {field.byes.map((o, i) => {
          const isChamp = field.champsByConf[o.team.conf]?.id === o.id;
          return (
            <Link className="seed-card" key={o.id} to={`/team/${o.id}`} state={{ from: 'playoff' }}>
              <div className="n">Seed {i + 1}</div>
              <div className="t"><TeamMark team={o.team} />{o.team.name}</div>
              <div className="c">
                {isChamp ? `${o.team.conf} champ` : 'At-large'} · {o.team.record}{o.rank ? ` · #${o.rank} overall` : ''}
              </div>
              <div className="byetag">First-round bye</div>
            </Link>
          );
        })}
      </div>

      <div className="bracket-label">
        First round{FIRST_ROUND_DATES[SEASON] ? ` — ${FIRST_ROUND_DATES[SEASON]}` : ''} — seeds 5–12
      </div>
      <div className="matchup-grid">
        {pairs.map(([ai, bi]) => {
          const a = field.seeds5to12[ai], b = field.seeds5to12[bi];
          if (!a || !b) return null;
          return (
            <div className="matchup-card" key={ai}>
              <TeamRow o={a} seedNum={5 + ai} />
              {/* The higher seed (always `a`, seeds 5-8) hosts the first-round game on its campus. */}
              <div className="matchup-vs">{hostLabel(a, b)}</div>
              <TeamRow o={b} seedNum={5 + bi} />
            </div>
          );
        })}
      </div>

      <div className="bracket-label">{final ? 'First four out' : 'On the bubble — seeds 13–16'}</div>
      <div className="bubble-list">
        {field.bubble.map((o, i) => {
          // Final: the committee's rank (its blurbs were written about the projection, so they go).
          const seedNum = final ? o.rank : 13 + i;
          return (
            <Link className="bubble-row" key={o.id} to={`/team/${o.id}`} state={{ from: 'playoff' }}>
              <span className="rk tabnum">{seedNum}</span>
              <TeamMark team={o.team} />
              <span className="nm">{o.team.name}</span>
              <span className="needs">{final ? o.team.record : (o.team.bubbleNote?.blurb ?? '')}</span>
            </Link>
          );
        })}
      </div>

      {!final && (
      <section className="card" style={{ marginTop: 24 }}>
        <div className="panel-title">
          <div>
            <h2>Path scenarios</h2>
            <p>What has to happen for the picture to change.</p>
          </div>
        </div>
        {fieldStorylines.length ? (
          <ul className="pred-list">
            {fieldStorylines.map((s, i) => (
              <li key={s.id}><span className="ic">{i + 1}</span><span>{s.blurb}</span></li>
            ))}
          </ul>
        ) : (
          <p style={{ fontSize: 12.5, color: 'var(--ink-2)', margin: 0 }}>
            No standout race gaps or bye/bubble-line collisions this week.
          </p>
        )}
      </section>
      )}

      {final ? (
        <p className="footnote">
          Field and seeds as announced by the CFP on Selection Day ({final.setOn}). The 5
          highest-ranked conference champions get automatic bids; seeding is straight by the
          committee's ranking, so the top 4 teams get byes whether or not they won their conference.
        </p>
      ) : (
      <p className="footnote">
        Seeding applies the real CFP rule (straight seeding since the 2025 season): the 5
        highest-ranked conference champions are guaranteed a spot in the field, but the 4 byes go
        to whichever teams rank highest overall — a non-champion can out-seed a lower-ranked
        champion for the bye. Each conference's "champion" here is just its current highest-ranked
        team — real championship games haven't been played in this model.
        {PLAYOFF_PICTURE_IS_EARLY && (
          <> This week's ranking comes from the {weekSource} — the CFP committee hasn't released
          its first ranking of the season yet, so this is a projection, not an official field.</>
        )}
      </p>
      )}
    </div>
  );
}
