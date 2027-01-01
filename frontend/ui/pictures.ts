// Every picture of the new design, day and night. The files are @2x and @3x.
import type { ImageSourcePropType } from 'react-native';

type Pair = { day: ImageSourcePropType; night: ImageSourcePropType };

export const pictures = {
  'anchor': { day: require('../assets/ui/anchor-day.png'), night: require('../assets/ui/anchor-night.png') },
  'boat-dry': { day: require('../assets/ui/boat-dry-day.png'), night: require('../assets/ui/boat-dry-night.png') },
  'bottle': { day: require('../assets/ui/bottle-day.png'), night: require('../assets/ui/bottle-night.png') },
  'buoy-base': { day: require('../assets/ui/buoy-base-day.png'), night: require('../assets/ui/buoy-base-night.png') },
  'buoy-cut': { day: require('../assets/ui/buoy-cut-day.png'), night: require('../assets/ui/buoy-cut-night.png') },
  'compass-face': { day: require('../assets/ui/compass-face-day.png'), night: require('../assets/ui/compass-face-night.png') },
  'iceberg-cut': { day: require('../assets/ui/iceberg-cut-day.png'), night: require('../assets/ui/iceberg-cut-night.png') },
  'iceberg-sea': { day: require('../assets/ui/iceberg-sea-day.png'), night: require('../assets/ui/iceberg-sea-night.png') },
  'iceberg-top': { day: require('../assets/ui/iceberg-top-day.png'), night: require('../assets/ui/iceberg-top-night.png') },
  'lantern-case': { day: require('../assets/ui/lantern-case-day.png'), night: require('../assets/ui/lantern-case-night.png') },
  'lighthouse-tower': { day: require('../assets/ui/lighthouse-tower-day.png'), night: require('../assets/ui/lighthouse-tower-night.png') },
  'logo': { day: require('../assets/ui/logo-day.png'), night: require('../assets/ui/logo-night.png') },
  'logo-small': { day: require('../assets/ui/logo-small-day.png'), night: require('../assets/ui/logo-small-night.png') },
  'octo-happy': { day: require('../assets/ui/octo-happy-day.png'), night: require('../assets/ui/octo-happy-night.png') },
  'octo-ready-face': { day: require('../assets/ui/octo-ready-face-day.png'), night: require('../assets/ui/octo-ready-face-night.png') },
  'octo-think': { day: require('../assets/ui/octo-think-day.png'), night: require('../assets/ui/octo-think-night.png') },
  'octo-worry': { day: require('../assets/ui/octo-worry-day.png'), night: require('../assets/ui/octo-worry-night.png') },
  'shell': { day: require('../assets/ui/shell-day.png'), night: require('../assets/ui/shell-night.png') },
  'shield': { day: require('../assets/ui/shield-day.png'), night: require('../assets/ui/shield-night.png') },
  'tag-logo': { day: require('../assets/ui/tag-logo-day.png'), night: require('../assets/ui/tag-logo-night.png') },
} satisfies Record<string, Pair>;

export type PictureName = keyof typeof pictures;

/** Milestone badges by the server's key (utils/milestones.ts). */
export const badges: Record<string, Pair> = {
  FIRST_DROP: { day: require('../assets/ui/badge-drop-day.png'), night: require('../assets/ui/badge-drop-night.png') },
  HANDS_ON: { day: require('../assets/ui/badge-handson-day.png'), night: require('../assets/ui/badge-handson-night.png') },
  DEEP_DIVE: { day: require('../assets/ui/badge-helmet-day.png'), night: require('../assets/ui/badge-helmet-night.png') },
  UNBROKEN_CHAIN: { day: require('../assets/ui/badge-chain-day.png'), night: require('../assets/ui/badge-chain-night.png') },
  STEADY_WEEK: { day: require('../assets/ui/badge-week-day.png'), night: require('../assets/ui/badge-week-night.png') },
  MOORED: { day: require('../assets/ui/badge-moored-day.png'), night: require('../assets/ui/badge-moored-night.png') },
  BACK_IN_THE_WATER: { day: require('../assets/ui/badge-ring-day.png'), night: require('../assets/ui/badge-ring-night.png') },
  TEN_FATHOMS: { day: require('../assets/ui/badge-lead-day.png'), night: require('../assets/ui/badge-lead-night.png') },
  HUNDRED_FATHOMS: { day: require('../assets/ui/badge-whale-day.png'), night: require('../assets/ui/badge-whale-night.png') },
  HOLDING_THE_LINE: { day: require('../assets/ui/badge-wheel-day.png'), night: require('../assets/ui/badge-wheel-night.png') },
  IRON_GRIP: { day: require('../assets/ui/badge-crab-day.png'), night: require('../assets/ui/badge-crab-night.png') },
  SHARP_MEMORY: { day: require('../assets/ui/badge-pearl-day.png'), night: require('../assets/ui/badge-pearl-night.png') },
};

/** Shown for a milestone that isn't earned yet, and for a key this version doesn't know. */
export const badgeLocked: Pair = { day: require('../assets/ui/badge-locked-day.png'), night: require('../assets/ui/badge-locked-night.png') };
