import { dancerSkins, type DancerSkinId } from './dancer-skins'
import { idlePose, type Pose } from './shared-motions'
import type { Motion } from './skin-types'

export { idlePose, victoryPose, type Pose } from './shared-motions'

export const dancerMotion = Object.fromEntries(
  Object.entries(dancerSkins).map(([id, skin]) => [id, skin.motion]),
) as Record<DancerSkinId, Motion>

export function dancePoseAtBeat(skin: DancerSkinId, beat: number): Pose {
  if (!Number.isFinite(beat) || beat < 0) return idlePose
  const phrase = Math.floor(beat / 8)
  const withinPhrase = beat % 8
  if (withinPhrase >= 6) {
    const stunt = dancerSkins[skin].stunts[phrase % 2]
    return stunt[Math.floor((withinPhrase - 6) * 4)]
  }
  const { dance } = dancerMotion[skin]
  // Three two-beat moves lead into the stunt at the end of each phrase.
  const moveIndex = phrase * 3 + Math.floor(withinPhrase / 2)
  const move = dance[moveIndex % dance.length]
  return move[Math.floor((withinPhrase % 2) * move.length / 2)]
}

