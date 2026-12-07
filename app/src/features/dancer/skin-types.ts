import type { Pose } from './shared-motions'

type Color = 'pants' | 'pantsShade' | 'sleeve' | 'sleeveShade' | 'jacket' | 'jacketShade' | 'hem' |
  'accent' | 'shirt' | 'shoes' | 'sole' | 'skin' | 'hair' | 'hairLight'
type Decoration = { d: string; fill: Color | `#${string}`; when?: 'front' | 'back'; opacity?: number }

export type Motion = { dance: Pose[][]; downcast: [Pose, Pose]; critical: [Pose, Pose, Pose, Pose] }
export type DancerSkin = {
  name: string
  colors: Record<Color, string>
  ears?: Decoration[]
  headwear?: Decoration[]
  coat?: Decoration[]
  stunts: [Pose[], Pose[]]
  motion: Motion
}
