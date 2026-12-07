import { describe, expect, it } from 'vitest';

import { deepseekChatUrl } from './deepseek-support.client.js';

describe('deepseekChatUrl', () => {
  it('agrega /v1 cuando la base es la de la documentación', () => {
    expect(deepseekChatUrl('https://api.deepseek.com')).toBe('https://api.deepseek.com/v1/chat/completions');
    expect(deepseekChatUrl(undefined)).toBe('https://api.deepseek.com/v1/chat/completions');
  });

  it('respeta la base que ya trae /v1', () => {
    expect(deepseekChatUrl('https://api.deepseek.com/v1')).toBe('https://api.deepseek.com/v1/chat/completions');
    expect(deepseekChatUrl('https://api.deepseek.com/v1/')).toBe('https://api.deepseek.com/v1/chat/completions');
  });
});
