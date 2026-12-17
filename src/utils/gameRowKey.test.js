import { describe, it, expect } from 'vitest';
import { gameRowKey } from './gameRowKey.js';
import { teamById } from '../data/teams.js';

describe('gameRowKey', () => {
  it('tells apart two games filed under the same week', () => {
    const a = gameRowKey({ wk: 1, oppId: 'san-jose-state' });
    const b = gameRowKey({ wk: 1, oppId: 'fresno-state' });
    expect(a).not.toBe(b);
  });

  it('is unique for the teams with two week-1 games in the committed data', () => {
    for (const id of ['usc', 'memphis', 'florida-state', 'stanford', 'georgia']) {
      const keys = (teamById(id)?.games ?? []).map(gameRowKey);
      expect(new Set(keys).size).toBe(keys.length);
    }
  });
});
