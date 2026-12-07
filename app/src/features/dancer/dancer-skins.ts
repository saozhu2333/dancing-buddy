import classic from './skins/classic'
import neonCat from './skins/neon-cat'
import sunsetDj from './skins/sunset-dj'
import starPilot from './skins/star-pilot'
import { localSkins } from './skins/local-skins'

export const dancerSkins = {
  classic,
  'neon-cat': neonCat,
  'sunset-dj': sunsetDj,
  'star-pilot': starPilot,
  ...localSkins,
}
export type DancerSkinId = keyof typeof dancerSkins
export const defaultDancerSkin = 'classic' satisfies DancerSkinId
export const dancerSkinIds = Object.keys(dancerSkins) as DancerSkinId[]
