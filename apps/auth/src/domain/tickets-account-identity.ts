const foldPersonName = (value: string): string =>
  value.normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase('es').replace(/\s+/gu, ' ').trim();

export const sameTicketsAccount = (
  profile: {
    readonly documentNumber: string;
    readonly firstName: string;
    readonly paternalLastName: string;
    readonly maternalLastName?: string | null;
  } | null,
  incoming: { readonly documentNumber: string; readonly fullName: string },
): boolean => {
  if (!profile) return false;
  const stored = [profile.firstName, profile.paternalLastName, profile.maternalLastName ?? '']
    .map((part) => part.trim())
    .filter(Boolean)
    .join(' ');
  return profile.documentNumber === incoming.documentNumber.trim()
    && foldPersonName(stored) === foldPersonName(incoming.fullName);
};
