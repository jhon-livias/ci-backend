export const foldPersonName = (value: string): string =>
  value.normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase('es').replace(/\s+/gu, ' ').trim();

export const samePersonIdentity = (
  current: { readonly fullName: string; readonly document: string },
  incoming: { readonly fullName: string; readonly document: string },
): boolean =>
  current.document.trim() === incoming.document.trim()
  && foldPersonName(current.fullName) === foldPersonName(incoming.fullName);
