// The narration API call (scripts/narrate.mjs), split out so the request shape and response
// handling can be tested with a mocked client.
//
// Claude Opus 5.5 rejects forced tool use (tool_choice type 'tool' returns a 400), so the blurbs
// come back through structured outputs: output_config.format with a JSON schema, read from the
// response's text block. Thinking is always on for this model and draws from max_tokens, so
// `thinking` is left unset and max_tokens keeps headroom. Effort is set explicitly because Opus
// 5.5 defaults to 'medium' (Opus 5 defaulted to 'high'). A classifier decline is retried
// server-side on Anthropic's recommended fallback model (fallbacks: 'default', beta header below);
// a refusal that survives that, or a truncated reply, throws so narrate.mjs uses its
// deterministic fallback blurbs and retries those items next run.

export const MODEL = 'claude-opus-5-5';
export const EFFORT = 'medium';
export const MAX_TOKENS = 8192;
export const FALLBACK_BETA = 'server-side-fallback-2026-07-01';

const row = (idKey) => ({
  type: 'object',
  properties: { [idKey]: { type: 'string' }, blurb: { type: 'string' } },
  required: [idKey, 'blurb'],
  additionalProperties: false,
});
const list = (idKey) => ({ type: 'array', items: row(idKey) });

// Structured outputs need additionalProperties: false on every object, top level and array items.
export const OUTPUT_SCHEMA = {
  type: 'object',
  properties: {
    games: list('id'),
    rankedNextGames: list('id'),
    predictions: list('teamId'),
    fieldStorylines: list('id'),
    bubbleNotes: list('teamId'),
  },
  required: ['games', 'rankedNextGames', 'predictions', 'fieldStorylines', 'bubbleNotes'],
  additionalProperties: false,
};

export function buildBlurbRequest(systemPrompt, facts) {
  return {
    model: MODEL,
    max_tokens: MAX_TOKENS,
    system: systemPrompt,
    betas: [FALLBACK_BETA],
    fallbacks: 'default',
    output_config: { effort: EFFORT, format: { type: 'json_schema', schema: OUTPUT_SCHEMA } },
    messages: [
      {
        role: 'user',
        content: `Write blurbs for these games, ranked-team next games, predictions, field storylines, and bubble notes (any section may be empty -- return an empty array for it):\n\n${JSON.stringify(facts, null, 2)}`,
      },
    ],
  };
}

// Returns the parsed { games, rankedNextGames, ... } object, or throws.
export function parseBlurbResponse(response) {
  if (response.stop_reason === 'refusal') {
    const cat = response.stop_details?.category ?? 'unknown';
    throw new Error(`Model declined the request (refusal, category ${cat})`);
  }
  if (response.stop_reason === 'max_tokens') {
    throw new Error(`Reply cut off at max_tokens (${MAX_TOKENS}) before the JSON finished`);
  }
  // Find text by block type, never by position: thinking blocks (and a fallback block, if a
  // fallback model answered) can come first.
  const text = (response.content ?? []).filter((b) => b.type === 'text').map((b) => b.text).join('');
  if (!text.trim()) throw new Error('No text block in the response');
  return JSON.parse(text);
}

export async function fetchBlurbs(client, systemPrompt, facts) {
  const response = await client.beta.messages.create(buildBlurbRequest(systemPrompt, facts));
  const u = response.usage ?? {};
  const fellBack = (u.iterations ?? []).some((it) => it.type === 'fallback_message');
  console.log(`Narration usage: ${u.input_tokens ?? '?'} input / ${u.output_tokens ?? '?'} output tokens (${response.model ?? MODEL}${fellBack ? `, served by fallback after ${MODEL} declined` : ''}).`);
  return parseBlurbResponse(response);
}
