import React, { createContext, useContext } from 'react';
import { useColorScheme } from 'react-native';
import { palettes, type Palette } from './theme';

const Ctx = createContext<Palette | null>(null);

/** Follows the phone's light / dark setting. `night` forces one (gallery, tests). */
export function ThemeProvider({ night, children }: { night?: boolean; children: React.ReactNode }) {
  const scheme = useColorScheme();
  const isNight = night ?? scheme === 'dark';
  return <Ctx.Provider value={isNight ? palettes.night : palettes.day}>{children}</Ctx.Provider>;
}

/** The colours to use now. */
export function useUI(): Palette {
  const forced = useContext(Ctx);
  const scheme = useColorScheme();
  return forced ?? (scheme === 'dark' ? palettes.night : palettes.day);
}
