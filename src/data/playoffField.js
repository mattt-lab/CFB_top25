// The 12-team field every page should show: the committee's real bracket once Selection Day has
// set it (FINAL_BRACKET in playoffSchedule.js), else the site's own projection (computeField).
// Shared by Playoff Watch, the conference pages and the conference directory so none of them
// keeps saying "projected" after the field is set.
import { computeField, teamById, SEASON } from './teams.js';
import { FINAL_BRACKET } from './playoffSchedule.js';

// The real field in computeField's shape: { byes, seeds5to12, bubble, champsByConf, allTeams }.
// `rank` is the team's spot in the latest ranking (null if unranked, e.g. an auto-bid champion
// outside the top 25); the bubble is the committee's highest-ranked teams left out.
export function finalField(final, projected) {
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

// { field, final } -- `final` is this season's FINAL_BRACKET entry (null until Selection Day).
export function playoffField(weekIdx, season = SEASON) {
  const projected = computeField(weekIdx);
  const final = FINAL_BRACKET[season] ?? null;
  return { field: final ? finalField(final, projected) : projected, final };
}

// Once Selection Day has set the field: { inField, seed } (seed null when out). Null before then,
// so callers fall back to the rank-based odds model (playoffOddsFor in teams.js). Every "Make CFP"
// display uses this -- odds like "71%" stop making sense once the answer is known.
export function fieldStatus(teamId, season = SEASON) {
  const final = FINAL_BRACKET[season];
  if (!final) return null;
  const i = final.seeds.indexOf(teamId);
  return { inField: i !== -1, seed: i === -1 ? null : i + 1 };
}

// True once this season's real bracket is in (table headers switch from "Make CFP" to "CFP").
export const FIELD_IS_SET = Boolean(FINAL_BRACKET[SEASON]);
