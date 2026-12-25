import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import type { LoadedLocale } from '@shared/types';
import { BrandMark } from '@/components/BrandMark';
import { makeLocalePack, setCoreLocales, translate, type LocalePack } from './core';

interface I18nContextValue {
  language: string;
  languages: LocalePack[];
  direction: 'ltr' | 'rtl';
  setLanguage: (code: string) => void;
  t: (key: string, params?: Record<string, string | number>) => string;
}

const I18nContext = createContext<I18nContextValue | null>(null);

const STORAGE_KEY = 'loopi.language';

function chooseInitialLanguage(packs: LocalePack[]): string {
  let saved: string | null = null;
  try {
    saved = window.localStorage.getItem(STORAGE_KEY);
  } catch {
    saved = null;
  }
  if (saved && packs.some((pack) => pack.code === saved)) {
    return saved;
  }
  if (packs.some((pack) => pack.code === 'en')) {
    return 'en';
  }
  return packs[0]?.code ?? 'en';
}

function applyDocumentLanguage(pack: LocalePack | null): void {
  if (!pack) return;
  document.documentElement.lang = pack.code;
  document.documentElement.dir = pack.meta.direction;
}

export function I18nProvider({ children }: { children: ReactNode }) {
  const [packs, setPacks] = useState<LocalePack[]>([]);
  const [language, setLanguageState] = useState('');
  const [loadError, setLoadError] = useState(false);

  useEffect(() => {
    let cancelled = false;
    window.loopi
      .loadLocales()
      .then((raw: LoadedLocale[]) => {
        if (cancelled) return;
        const nextPacks = raw
          .map((locale) => makeLocalePack(locale.code, locale.messages))
          .filter((pack) => Object.keys(pack.messages).length > 0);
        setPacks(nextPacks);
        const initial = chooseInitialLanguage(nextPacks);
        const english = nextPacks.find((pack) => pack.code === 'en') ?? nextPacks[0] ?? null;
        const selected = nextPacks.find((pack) => pack.code === initial) ?? english;
        setCoreLocales(selected, english);
        applyDocumentLanguage(selected);
        setLanguageState(selected?.code ?? 'en');
        if (nextPacks.length === 0) {
          setLoadError(true);
        }
      })
      .catch(() => {
        if (!cancelled) setLoadError(true);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const setLanguage = useCallback(
    (code: string) => {
      const selected = packs.find((pack) => pack.code === code);
      if (!selected) return;
      const english = packs.find((pack) => pack.code === 'en') ?? packs[0] ?? null;
      setCoreLocales(selected, english);
      applyDocumentLanguage(selected);
      setLanguageState(code);
      try {
        window.localStorage.setItem(STORAGE_KEY, code);
      } catch {
        // Language choice simply is not persisted when storage is unavailable.
      }
    },
    [packs],
  );

  const t = useCallback(
    (key: string, params?: Record<string, string | number>) => translate(key, params),
    // The function identity has to change when the active language changes so
    // memoized children that depend on t re-render.
    [language],
  );

  const activePack = packs.find((pack) => pack.code === language) ?? null;
  const value = useMemo<I18nContextValue>(
    () => ({
      language: language || 'en',
      languages: packs,
      direction: activePack?.meta.direction ?? 'ltr',
      setLanguage,
      t,
    }),
    [activePack, language, packs, setLanguage, t],
  );

  if (loadError) {
    return (
      <div className="splash-screen" role="alert">
        <BrandMark size={64} />
        <p className="splash-error">Loopi could not load its language files.</p>
      </div>
    );
  }

  if (!activePack) {
    return (
      <div className="splash-screen" aria-busy="true">
        <BrandMark size={64} />
      </div>
    );
  }

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18nContextValue {
  const value = useContext(I18nContext);
  if (!value) {
    throw new Error('useI18n must be used inside I18nProvider.');
  }
  return value;
}

/** Access the active message pack outside React components. */
export function tGlobal(key: string, params?: Record<string, string | number>): string {
  return translate(key, params);
}
