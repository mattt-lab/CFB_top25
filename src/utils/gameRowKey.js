// React key for a row of a team's game log (teams[id].games). Week alone isn't unique: CFBD files
// the late-August "Week 0" games under week 1, so e.g. USC (San José State Aug 29, Fresno State
// Sep 4) has two week-1 games. A team never plays the same opponent twice in one week.
export function gameRowKey(g) {
  return `${g.wk}-${g.oppId ?? g.opp}`;
}
