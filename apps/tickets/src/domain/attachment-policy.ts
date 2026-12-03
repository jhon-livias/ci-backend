export const MAX_ATTACHMENTS = 5;
export const MAX_ATTACHMENT_BYTES = 2 * 1024 * 1024;
export const MAX_TOTAL_ATTACHMENT_BYTES = 8 * 1024 * 1024;

const ALLOWED_MIME = new Map<string, string>([
  ['pdf', 'application/pdf'],
  ['png', 'image/png'],
  ['jpg', 'image/jpeg'],
  ['jpeg', 'image/jpeg'],
  ['doc', 'application/msword'],
  ['docx', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'],
  ['xls', 'application/vnd.ms-excel'],
  ['xlsx', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'],
  ['txt', 'text/plain'],
]);

const BLOCKED_EXTENSIONS = new Set(['exe', 'bat', 'cmd', 'com', 'js', 'mjs', 'msi', 'dll', 'sh', 'ps1', 'html', 'htm', 'svg', 'zip', 'rar', '7z']);

export interface StoredAttachment {
  readonly fileName: string;
  readonly mimeType: string;
  readonly content: Buffer;
}

export const decodeAttachment = (fileName: string, mimeType: string, contentBase64: string): StoredAttachment => {
  const base = fileName.replace(/\\/gu, '/').split('/').pop()?.trim() ?? '';
  if (!base || base === '.' || base === '..' || base.length > 200) {
    throw new Error('El nombre del archivo no es válido.');
  }
  const parts = base.toLowerCase().split('.');
  const extension = parts.length > 1 ? parts[parts.length - 1] ?? '' : '';
  const expected = ALLOWED_MIME.get(extension);
  if (!expected || parts.slice(0, -1).some((part) => BLOCKED_EXTENSIONS.has(part))) {
    throw new Error('Solo se admiten PDF, imágenes JPG o PNG, Word, Excel y TXT.');
  }
  const declared = mimeType.trim().toLowerCase();
  if (declared && declared !== 'application/octet-stream' && declared !== expected) {
    throw new Error('El tipo del archivo no coincide con su extensión.');
  }
  const normalized = contentBase64.replace(/\s/gu, '');
  if (!normalized || !/^[A-Za-z0-9+/]*={0,2}$/u.test(normalized)) {
    throw new Error('El archivo está dañado.');
  }
  const content = Buffer.from(normalized, 'base64');
  if (content.length === 0) throw new Error('El archivo está vacío.');
  if (content.length > MAX_ATTACHMENT_BYTES) throw new Error('Cada archivo puede pesar hasta 2 MB.');
  return { fileName: base, mimeType: expected, content };
};
