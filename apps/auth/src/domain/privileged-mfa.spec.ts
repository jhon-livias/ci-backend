import { describe, expect, it } from 'vitest';

import { requiresMfa } from './privileged-mfa.js';

describe('requiresMfa', () => {
  it('deja el segundo factor opcional para cualquier rol', () => {
    expect(requiresMfa(['ADMINISTRATOR'])).toBe(false);
    expect(requiresMfa(['DIRECTOR'])).toBe(false);
    expect(requiresMfa(['STUDENT'])).toBe(false);
    expect(requiresMfa([], ['tickets.admin'])).toBe(false);
    expect(requiresMfa([], ['tickets.area_manager'])).toBe(false);
    expect(requiresMfa([], ['tickets.assistant'])).toBe(false);
    expect(requiresMfa([], ['tickets.requester'])).toBe(false);
    expect(requiresMfa([], ['study-plans.faculty'])).toBe(false);
  });
});
