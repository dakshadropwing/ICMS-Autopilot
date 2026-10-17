'use client';

import React, { createContext, useContext } from 'react';

// Portal is light-only. The type is kept so callers compile without changes.
export type PortalTheme = 'light';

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

export const ThemeProvider = ({ children }: { children: React.ReactNode }) => (
  <ThemeContext.Provider value={{ theme: 'light', toggleTheme: () => {}, setTheme: () => {} }}>
    {children}
  </ThemeContext.Provider>
);
