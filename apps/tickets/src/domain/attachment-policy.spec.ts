import { describe, expect, it } from 'vitest';

import { decodeAttachment, MAX_ATTACHMENT_BYTES } from './attachment-policy.js';

describe('attachment policy', () => {
  it('accepts a small pdf', () => {
    const file = decodeAttachment('captura.pdf', 'application/pdf', Buffer.from('hola').toString('base64'));
    expect(file.fileName).toBe('captura.pdf');
    expect(file.mimeType).toBe('application/pdf');
    expect(file.content.toString()).toBe('hola');
  });

  it('rejects forbidden extensions, double extensions and oversized files', () => {
    expect(() => decodeAttachment('virus.exe', 'application/octet-stream', Buffer.from('x').toString('base64'))).toThrow(/Solo se admiten/);
    expect(() => decodeAttachment('informe.exe.pdf', 'application/pdf', Buffer.from('x').toString('base64'))).toThrow(/Solo se admiten/);
    expect(() => decodeAttachment('grande.pdf', 'application/pdf', Buffer.alloc(MAX_ATTACHMENT_BYTES + 1).toString('base64'))).toThrow(/2 MB/);
  });

  it('rejects a mime type that does not match the extension', () => {
    expect(() => decodeAttachment('notas.txt', 'application/pdf', Buffer.from('x').toString('base64'))).toThrow(/no coincide/);
  });
});
