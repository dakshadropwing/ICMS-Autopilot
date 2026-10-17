"use client";

import { createContext, useContext } from "react";

export type AppTheme = "light" | "dark";

export const AppThemeContext = createContext<AppTheme>("light");
export const useAppTheme = () => useContext(AppThemeContext);
