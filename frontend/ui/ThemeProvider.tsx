import React, { createContext, useContext } from 'react';
import { useColorScheme } from 'react-native';
import { isNightLook } from '../utils/appearance';
import { useAppearance } from '../utils/appearanceSetting';
import { palettes, type Palette } from './theme';

const Ctx = createContext<Palette | null>(null);

/** Settings → Appearance; on Auto, the phone's light / dark setting. */
function useNight(): boolean {
  const scheme = useColorScheme();
  return isNightLook(useAppearance() ?? 'auto', scheme);
}

/** Gives the day or night colours. `night` forces one (gallery, tests). */
export function ThemeProvider({ night, children }: { night?: boolean; children: React.ReactNode }) {
  const chosen = useNight();
  return <Ctx.Provider value={night ?? chosen ? palettes.night : palettes.day}>{children}</Ctx.Provider>;
}

/** The colours to use now. */
export function useUI(): Palette {
  const given = useContext(Ctx);
  const night = useNight();
  return given ?? (night ? palettes.night : palettes.day);
}
