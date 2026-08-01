import { describe, expect, it } from 'vitest';

import { parseFrame } from './realtime.js';

describe('parseFrame', () => {
  it('parses a JSON object body', () => {
    expect(parseFrame<{ id: number }>('{"id":7}')).toEqual({ id: 7 });
  });

  it('unwraps a double-encoded body', () => {
    // Some publishers historically sent JSON.stringify(JSON.stringify(x)).
    expect(parseFrame<{ id: number }>('"{\\"id\\":7}"')).toEqual({ id: 7 });
  });

  it('returns null rather than throwing on a malformed body', () => {
    // A single bad frame must not kill the subscription.
    expect(parseFrame('not json')).toBeNull();
  });
});
