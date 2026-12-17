import { describe, it, expect } from 'vitest';
import { fieldStatus, playoffField } from './playoffField.js';
import { WEEK_IDX_MAX } from './teams.js';

describe('fieldStatus', () => {
  it('gives the real seed for a team in the 2026 field, and Out for one left out', () => {
    expect(fieldStatus('tennessee', 2026)).toEqual({ inField: true, seed: 6 });
    expect(fieldStatus('boise-state', 2026)).toEqual({ inField: true, seed: 12 });
    expect(fieldStatus('usc', 2026)).toEqual({ inField: false, seed: null });
  });

  it('is null for a season with no bracket yet, so callers use the odds model', () => {
    expect(fieldStatus('tennessee', 2099)).toBeNull();
  });
});

describe('playoffField', () => {
  it('uses the real bracket once it is set', () => {
    const { field, final } = playoffField(WEEK_IDX_MAX, 2026);
    expect(final).not.toBeNull();
    expect(field.seeds5to12.at(-1).id).toBe('boise-state');
    expect(field.champsByConf.SEC.id).toBe('georgia');
  });

  it('falls back to the projection for a season with no bracket', () => {
    const { final, field } = playoffField(WEEK_IDX_MAX, 2099);
    expect(final).toBeNull();
    expect(field.byes).toHaveLength(4);
  });
});
