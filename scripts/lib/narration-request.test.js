import { describe, it, expect, vi } from 'vitest';
import { MODEL, OUTPUT_SCHEMA, buildBlurbRequest, parseBlurbResponse, fetchBlurbs } from './narration-request.mjs';

const blurbs = {
  games: [{ id: 'g1', blurb: 'Texas hosts Boise State.' }],
  rankedNextGames: [],
  predictions: [{ teamId: 'texas', blurb: 'Texas holds.' }],
  fieldStorylines: [],
  bubbleNotes: [],
};
const ok = (extra = {}) => ({
  model: MODEL,
  stop_reason: 'end_turn',
  content: [{ type: 'thinking', thinking: '', signature: 'sig' }, { type: 'text', text: JSON.stringify(blurbs) }],
  usage: { input_tokens: 100, output_tokens: 50 },
  ...extra,
});
const mockClient = (response) => ({ beta: { messages: { create: vi.fn(async () => response) } } });

function everyObject(schema, visit) {
  if (schema?.type === 'object') visit(schema);
  for (const v of Object.values(schema?.properties ?? {})) everyObject(v, visit);
  if (schema?.items) everyObject(schema.items, visit);
}

describe('buildBlurbRequest', () => {
  const req = buildBlurbRequest('sys', { games: [] });
  it('uses structured outputs on Opus 5.5 with explicit effort and the default fallback, no forced tool', () => {
    expect(req.model).toBe('claude-opus-5-5');
    expect(req.output_config).toEqual({ effort: 'medium', format: { type: 'json_schema', schema: OUTPUT_SCHEMA } });
    expect(req.fallbacks).toBe('default');
    expect(req.betas).toEqual(['server-side-fallback-2026-07-01']);
    expect(req).not.toHaveProperty('tools');
    expect(req).not.toHaveProperty('tool_choice');
    expect(req).not.toHaveProperty('thinking');
    expect(req.max_tokens).toBe(8192);
  });
  it('sets additionalProperties: false on every object and keeps every required list', () => {
    let objects = 0;
    everyObject(OUTPUT_SCHEMA, (o) => {
      objects++;
      expect(o.additionalProperties).toBe(false);
      expect(o.required).toEqual(Object.keys(o.properties));
    });
    expect(objects).toBe(6); // top level + one item object per section
  });
});

describe('parseBlurbResponse / fetchBlurbs', () => {
  it('parses the JSON from the text block when a thinking block comes first', async () => {
    const client = mockClient(ok());
    await expect(fetchBlurbs(client, 'sys', {})).resolves.toEqual(blurbs);
    expect(client.beta.messages.create).toHaveBeenCalledTimes(1);
  });
  it('still parses when a fallback model answered (fallback block before the text)', () => {
    const r = ok({ content: [{ type: 'fallback', from: { model: MODEL }, to: { model: 'claude-opus-5' } }, { type: 'text', text: JSON.stringify(blurbs) }] });
    expect(parseBlurbResponse(r)).toEqual(blurbs);
  });
  it('throws on a refusal so narrate.mjs falls back to deterministic blurbs', async () => {
    const client = mockClient({ stop_reason: 'refusal', stop_details: { type: 'refusal', category: 'cyber' }, content: [], usage: {} });
    await expect(fetchBlurbs(client, 'sys', {})).rejects.toThrow(/refusal/);
  });
  it('throws when the reply is cut off at max_tokens', () => {
    expect(() => parseBlurbResponse(ok({ stop_reason: 'max_tokens' }))).toThrow(/max_tokens/);
  });
  it('throws when there is no text block', () => {
    expect(() => parseBlurbResponse(ok({ content: [{ type: 'thinking', thinking: '' }] }))).toThrow(/No text block/);
  });
});
