import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { api } from '../api/client';
import { useAuth } from './AuthContext';
import { en, type TranslationKey } from '../i18n/en';
import { es } from '../i18n/es';
import type { UILanguage, UITheme } from '../types';

const LS_LANG_KEY = 'mashelley_lang';
const LS_THEME_KEY = 'mashelley_theme';

const dictionaries: Record<UILanguage, Record<TranslationKey, string>> = { en, es };

interface PreferencesContextValue {
  lang: UILanguage;
  theme: UITheme;
  setLang: (next: UILanguage) => void;
  setTheme: (next: UITheme) => void;
  toggleTheme: () => void;
  t: (key: TranslationKey, vars?: Record<string, string | number>) => string;
}

const PreferencesContext = createContext<PreferencesContextValue | null>(null);

function readStoredLang(): UILanguage {
  try {
    return localStorage.getItem(LS_LANG_KEY) === 'es' ? 'es' : 'en';
  } catch {
    return 'en';
  }
}

function readStoredTheme(): UITheme {
  try {
    return localStorage.getItem(LS_THEME_KEY) === 'dark' ? 'dark' : 'light';
  } catch {
    return 'light';
  }
}

export function PreferencesProvider({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const qc = useQueryClient();
  const [lang, setLangState] = useState<UILanguage>(readStoredLang);
  const [theme, setThemeState] = useState<UITheme>(readStoredTheme);

  // Sync from authenticated user profile when logged in.
  useEffect(() => {
    if (!user) return;
    if (user.ui_language === 'en' || user.ui_language === 'es') {
      setLangState(user.ui_language);
      try {
        localStorage.setItem(LS_LANG_KEY, user.ui_language);
      } catch {
        // ignore
      }
    }
    if (user.ui_theme === 'light' || user.ui_theme === 'dark') {
      setThemeState(user.ui_theme);
      try {
        localStorage.setItem(LS_THEME_KEY, user.ui_theme);
      } catch {
        // ignore
      }
    }
  }, [user?.id, user?.ui_language, user?.ui_theme]);

  // Apply html.dark class and html[lang] attribute.
  useEffect(() => {
    const root = document.documentElement;
    root.lang = lang;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, [lang, theme]);

  const persistRemote = useCallback(
    (patch: { ui_language?: UILanguage; ui_theme?: UITheme }) => {
      if (!user) return;
      api
        .updateMyPreferences(patch)
        .then((res) => {
          qc.setQueryData(['auth', 'me'], res.user);
        })
        .catch(() => {
          // keep local optimistic preference if offline/error
        });
    },
    [user, qc],
  );

  const setLang = useCallback(
    (next: UILanguage) => {
      setLangState(next);
      try {
        localStorage.setItem(LS_LANG_KEY, next);
      } catch {
        // ignore
      }
      persistRemote({ ui_language: next });
    },
    [persistRemote],
  );

  const setTheme = useCallback(
    (next: UITheme) => {
      setThemeState(next);
      try {
        localStorage.setItem(LS_THEME_KEY, next);
      } catch {
        // ignore
      }
      persistRemote({ ui_theme: next });
    },
    [persistRemote],
  );

  const toggleTheme = useCallback(() => {
    setTheme(theme === 'dark' ? 'light' : 'dark');
  }, [theme, setTheme]);

  const t = useCallback(
    (key: TranslationKey, vars?: Record<string, string | number>) => {
      const dict = dictionaries[lang] || en;
      let str = dict[key] ?? en[key] ?? key;
      if (vars) {
        for (const [k, v] of Object.entries(vars)) {
          str = str.replaceAll(`{{${k}}}`, String(v));
        }
      }
      return str;
    },
    [lang],
  );

  return (
    <PreferencesContext.Provider value={{ lang, theme, setLang, setTheme, toggleTheme, t }}>
      {children}
    </PreferencesContext.Provider>
  );
}

export function usePreferences() {
  const ctx = useContext(PreferencesContext);
  if (!ctx) {
    throw new Error('usePreferences must be used within PreferencesProvider');
  }
  return ctx;
}
