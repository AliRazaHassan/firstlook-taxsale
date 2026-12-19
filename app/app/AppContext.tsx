"use client";

import { createContext, useContext } from "react";
import type { FirstLookApp } from "./useFirstLookApp";

const AppContext = createContext<FirstLookApp | null>(null);

export const AppProvider = AppContext.Provider;

/** The page's state and actions, for the section components. */
export function useApp(): FirstLookApp {
  const app = useContext(AppContext);
  if (!app) throw new Error("useApp must be used inside AppProvider");
  return app;
}
