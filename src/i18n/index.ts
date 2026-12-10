import { es, type Strings } from './es';

const languages: Record<string, Strings> = { es };
let current: Strings = es;

export function setLanguage(code: string): void {
  current = languages[code] ?? es;
  document.documentElement.lang = code in languages ? code : 'es';
}

export function t(key: keyof Strings): string {
  return current[key];
}
