import { es, type Strings } from './es';

const languages: Record<string, Strings> = { es };
let current: Strings = es;

type TextKey = { [K in keyof Strings]: Strings[K] extends string ? K : never }[keyof Strings];
type ListKey = { [K in keyof Strings]: Strings[K] extends readonly string[] ? K : never }[keyof Strings];

export function setLanguage(code: string): void {
  current = languages[code] ?? es;
  document.documentElement.lang = code in languages ? code : 'es';
}

export function t(key: TextKey): string {
  return current[key];
}

export function lines(key: ListKey): readonly string[] {
  return current[key];
}
