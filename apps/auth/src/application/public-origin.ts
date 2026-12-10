const SECURE = /^https:\/\/[a-z0-9.-]+(?::\d+)?$/iu;
const LOCAL = /^http:\/\/localhost(?::\d+)?$/iu;

const origin = (value: string | undefined, fallback: string): string => {
  const text = value?.trim() ?? '';
  return SECURE.test(text) || LOCAL.test(text) ? text : fallback;
};

export const publicAppOrigin = (env: NodeJS.ProcessEnv = process.env): string =>
  origin(env.PUBLIC_APP_ORIGIN, 'https://sistema-idiomas.uprit.edu.pe');

export const publicApiOrigin = (env: NodeJS.ProcessEnv = process.env): string =>
  origin(env.PUBLIC_API_ORIGIN, 'https://sistema-idiomas.uprit.edu.pe');
