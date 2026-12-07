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

describe('final bracket', () => {
  it('has 12 distinct seeds, every champion among them, and every first-round game seed-consistent', async () => {
    const { FINAL_BRACKET } = await import('./playoffSchedule.js');
    for (const [season, b] of Object.entries(FINAL_BRACKET)) {
      expect(new Set(b.seeds).size).toBe(12);
      for (const id of Object.values(b.champions)) expect(b.seeds).toContain(id);
      // Real first-round pairs are 5v12, 6v11, 7v10, 8v9.
      const games = FIRST_ROUND_GAMES[season];
      if (games) {
        const pairs = [[4, 11], [5, 10], [6, 9], [7, 8]].map(([a, c]) => pairKey(b.seeds[a], b.seeds[c]));
        expect(pairs.sort()).toEqual(Object.keys(games).sort());
      }
    }
  });
});
