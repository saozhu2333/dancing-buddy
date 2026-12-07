import { dancerSkins, type DancerSkinId } from './dancer-skins'
import { idlePose, sharedDanceMoves, type Pose } from './shared-motions'
import type { Motion } from './skin-types'

export { idlePose, victoryPose, type Pose } from './shared-motions'

export const dancerMotion = Object.fromEntries(
  Object.entries(dancerSkins).map(([id, skin]) => [id, skin.motion]),
) as Record<DancerSkinId, Motion>

export function dancePoseAtBeat(skin: DancerSkinId, beat: number): Pose {
  if (beat < 0) return idlePose
  const phrase = Math.floor(beat / 8)
  const withinPhrase = beat % 8
  if (withinPhrase >= 6) {
    const stunt = dancerSkins[skin].stunts[phrase % 2]
    return stunt[Math.floor((withinPhrase - 6) * 4)]
  }
  const { dance } = dancerMotion[skin]
  const index = phrase % (dance.length + sharedDanceMoves.length)
  const move = index < dance.length ? dance[index] : sharedDanceMoves[index - dance.length]
  return move[Math.floor(beat * 2) % move.length]
}

