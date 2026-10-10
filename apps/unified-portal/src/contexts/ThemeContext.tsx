'use client';

import React, { createContext, useContext, useEffect, useState } from 'react';

export type PortalTheme = 'light' | 'dark';

interface ThemeContextType {
  theme: PortalTheme;
  toggleTheme: () => void;
  setTheme: (theme: PortalTheme) => void;
}

const ThemeContext = createContext<ThemeContextType>({
  theme: 'light',
  toggleTheme: () => {},
  setTheme: () => {},
});

export const useTheme = () => useContext(ThemeContext);

export const ThemeProvider = ({ children }: { children: React.ReactNode }) => {
  const [theme, setThemeState] = useState<PortalTheme>('light');

  useEffect(() => {
    try {
      const saved = localStorage.getItem('uniex_portal_theme') as PortalTheme | null;
      if (saved === 'dark' || saved === 'light') {
        setThemeState(saved);
        document.documentElement.setAttribute('data-theme', saved);
      } else if (window.matchMedia('(prefers-color-scheme: dark)').matches) {
        setThemeState('dark');
        document.documentElement.setAttribute('data-theme', 'dark');
      } else {
        document.documentElement.setAttribute('data-theme', 'light');
      }
    } catch {
      // ignore localStorage security errors if sandboxed
    }
  }, []);

  const setTheme = (newTheme: PortalTheme) => {
    setThemeState(newTheme);
    try {
      localStorage.setItem('uniex_portal_theme', newTheme);
    } catch {
      // ignore
    }
    document.documentElement.setAttribute('data-theme', newTheme);
  };

  const toggleTheme = () => {
    const next: PortalTheme = theme === 'dark' ? 'light' : 'dark';
    setTheme(next);
  };

  return (
    <ThemeContext.Provider value={{ theme, toggleTheme, setTheme }}>
      {children}
    </ThemeContext.Provider>
  );
};
