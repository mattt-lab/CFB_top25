import { describe, it, expect } from 'vitest';
import { regularSeasonOver, postseasonWindow } from './postseason-slate.mjs';

const now = new Date('2026-12-17T15:00:00Z');
const game = (id, startDate, extra = {}) => ({ id, startDate, homeTeam: `H${id}`, awayTeam: `A${id}`, ...extra });

describe('regularSeasonOver', () => {
  it('is true once every game is completed', () => {
    expect(regularSeasonOver([game(1, '2026-12-12T20:00:00Z', { completed: true })], now)).toBe(true);
  });

  it('is false while a game is still upcoming or only just kicked off', () => {
    expect(regularSeasonOver([game(1, '2026-12-19T20:00:00Z', { completed: false })], now)).toBe(false);
    expect(regularSeasonOver([game(1, '2026-12-17T10:00:00Z', { completed: false })], now)).toBe(false);
  });

  it('ignores a game left uncompleted well past kickoff (cancelled)', () => {
    expect(regularSeasonOver([game(1, '2026-11-01T20:00:00Z', { completed: false })], now)).toBe(true);
  });
});

describe('postseasonWindow', () => {
  const bowls = [
    game('old', '2026-12-13T20:00:00Z'),
    game('recent', '2026-12-16T02:00:00Z'),
    game('cfp', '2026-12-19T17:00:00Z'),
    game('edge', '2026-12-22T14:00:00Z'),
    game('later', '2026-12-26T17:00:00Z'),
    game('tbd', null),
  ];

  it('keeps the last two days and the next five, in kickoff order', () => {
    expect(postseasonWindow(bowls, now).map((g) => g.id)).toEqual(['recent', 'cfp', 'edge']);
  });

  it('stretches to the next game day when nothing is inside the window', () => {
    const jan = new Date('2027-01-15T12:00:00Z');
    const title = [game('semi', '2027-01-09T00:30:00Z'), game('title', '2027-01-26T00:30:00Z')];
    expect(postseasonWindow(title, jan).map((g) => g.id)).toEqual(['title']);
  });

  it('returns nothing when no postseason games exist yet', () => {
    expect(postseasonWindow([], now)).toEqual([]);
  });
});
