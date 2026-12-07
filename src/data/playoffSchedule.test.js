import { describe, it, expect } from 'vitest';
import { pairKey, firstRoundGame, FIRST_ROUND_GAMES } from './playoffSchedule.js';

describe('first-round game lookup', () => {
  it('finds a game by team pair in either order', () => {
    expect(pairKey('texas', 'boise-state')).toBe('boise-state|texas');
    const g = firstRoundGame(2026, 'texas', 'boise-state');
    expect(g).toEqual({ kickoff: '2026-12-19T15:30:00-05:00', tv: 'TNT/truTV/HBO Max' });
    expect(firstRoundGame(2026, 'boise-state', 'texas')).toBe(g);
  });

  it('returns null for a projected matchup that is not a real game, or an unknown season', () => {
    expect(firstRoundGame(2026, 'texas', 'usc')).toBeNull();
    expect(firstRoundGame(2027, 'texas', 'boise-state')).toBeNull();
  });

  it('keys every 2026 game by a sorted pair', () => {
    for (const key of Object.keys(FIRST_ROUND_GAMES[2026])) {
      const [a, b] = key.split('|');
      expect(pairKey(b, a)).toBe(key);
    }
  });
});
