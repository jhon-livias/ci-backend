export interface SupportCandidate {
  readonly id: string;
  readonly fullName: string;
  readonly roleTitle: string;
  readonly functions: string;
  readonly schedule: string;
  readonly isManager: boolean;
}

const STOPWORDS = new Set(['para', 'con', 'que', 'los', 'las', 'del', 'una', 'por', 'sus', 'este', 'esta', 'como']);

const tokens = (value: string): readonly string[] => value
  .toLocaleLowerCase('es')
  .normalize('NFD')
  .replace(/[\u0300-\u036f]/g, '')
  .split(/[^a-z0-9]+/u)
  .filter((token) => token.length > 2 && !STOPWORDS.has(token));

/** Acepta solo un integrante de la lista. Un id inventado por el modelo no asigna a nadie. */
export const parseSupportChoice = (content: string, candidates: readonly SupportCandidate[]): SupportCandidate | null => {
  const match = content.match(/\{[\s\S]*\}/u);
  if (!match) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(match[0]) as unknown;
  } catch {
    return null;
  }
  if (!parsed || typeof parsed !== 'object') return null;
  const memberId = (parsed as { memberId?: unknown }).memberId;
  if (typeof memberId !== 'string') return null;
  const wanted = memberId.trim().toLocaleLowerCase('es');
  if (!wanted) return null;
  return candidates.find((item) => item.id === memberId.trim() || item.fullName.toLocaleLowerCase('es') === wanted) ?? null;
};

/** Si el modelo no responde, elige por coincidencia de funciones y categoría. */
export const rankSupportCandidate = (
  categoryName: string,
  description: string,
  candidates: readonly SupportCandidate[],
): SupportCandidate | null => {
  if (candidates.length === 0) return null;
  const wanted = new Set(tokens(`${categoryName} ${description}`));
  const scored = candidates.map((candidate) => ({
    candidate,
    score: tokens(`${candidate.functions} ${candidate.roleTitle}`).reduce((sum, token) => sum + (wanted.has(token) ? 1 : 0), 0),
  }));
  scored.sort((left, right) => right.score - left.score
    || Number(left.candidate.isManager) - Number(right.candidate.isManager)
    || left.candidate.fullName.localeCompare(right.candidate.fullName, 'es'));
  const best = scored[0];
  if (!best) return null;
  if (best.score > 0) return best.candidate;
  return scored.find((item) => !item.candidate.isManager)?.candidate ?? best.candidate;
};
