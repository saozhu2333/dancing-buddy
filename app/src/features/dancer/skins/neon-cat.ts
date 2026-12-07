import type { DancerSkin } from '../skin-types'
import { spin, reverseSomersault, type Pose } from '../shared-motions'

const catPounce: Pose[] = [
  { body: [18, 25], arms: [[12, 23], [15, 17], [24, 23], [21, 17]], legs: [[13, 31], [9, 38], [24, 33], [22, 38]], face: 'left' },
  { body: [20, 21], arms: [[13, 18], [16, 14], [25, 20], [24, 15]], legs: [[13, 28], [14, 34], [25, 28], [28, 31]], face: 'left' },
  { body: [26, 25], arms: [[20, 23], [23, 17], [32, 23], [29, 17]], legs: [[20, 33], [22, 38], [31, 31], [35, 38]], face: 'right' },
  { body: [24, 21], arms: [[19, 20], [20, 15], [31, 18], [28, 14]], legs: [[19, 28], [16, 31], [31, 28], [30, 34]], face: 'right' },
]

const catPaws: Pose[] = [
  { body: [21, 23], arms: [[14, 24], [16, 18], [29, 24], [34, 25]], legs: [[17, 31], [16, 38], [26, 30], [29, 35]], face: 'left' },
  { body: [22, 24], arms: [[14, 24], [18, 20], [30, 25], [33, 23]], legs: [[16, 33], [15, 38], [27, 33], [29, 38]], face: 'left' },
  { body: [23, 23], arms: [[15, 24], [10, 25], [30, 24], [28, 18]], legs: [[18, 30], [15, 35], [27, 31], [28, 38]], face: 'right' },
  { body: [22, 24], arms: [[14, 25], [11, 23], [30, 24], [26, 20]], legs: [[17, 33], [15, 38], [28, 33], [29, 38]], face: 'right' },
]

const skin: DancerSkin = {
  name: '霓虹猫',
  colors: {
    pants: '#345974',
    pantsShade: '#203e5b',
    sleeve: '#51e9df',
    sleeveShade: '#249c9b',
    jacket: '#31c9c8',
    jacketShade: '#207a88',
    hem: '#176176',
    accent: '#84fff0',
    shirt: '#ecffac',
    shoes: '#ddfffa',
    sole: '#46dacb',
    skin: '#f2b990',
    hair: '#273951',
    hairLight: '#3c567a'
  },
  ears: [
    { d: 'M-7-17h2v1h2v3h-4zM5-17h2v4H3v-3h2z', fill: '#120d20' },
    { d: 'M-6-16h1v1h1v2h-2zM5-16h1v3H4v-2h1z', fill: 'accent' },
  ],
  stunts: [spin, reverseSomersault],
  motion: {
    dance: [catPounce, catPaws],
    critical: [
      { body: [16, 25], arms: [[10, 23], [12, 18], [23, 24], [26, 21]], legs: [[12, 33], [8, 38], [20, 31], [19, 36]], face: 'right' },
      { body: [23, 20], arms: [[17, 18], [21, 13], [29, 17], [35, 14]], legs: [[14, 26], [10, 29], [24, 29], [22, 34]], face: 'right' },
      { body: [28, 23], arms: [[21, 23], [19, 18], [34, 20], [38, 18]], legs: [[21, 30], [17, 33], [34, 30], [35, 35]], face: 'right' },
      { body: [26, 26], arms: [[19, 23], [16, 18], [33, 23], [36, 18]], legs: [[20, 33], [17, 38], [32, 33], [35, 38]], face: 'left' },
    ],
    downcast: [
      { body: [21, 25], arms: [[14, 25], [18, 21], [28, 25], [25, 21]], legs: [[16, 32], [13, 38], [26, 32], [29, 38]], headDrop: 1 },
      { body: [21, 29], arms: [[14, 29], [17, 25], [27, 29], [25, 25]], legs: [[14, 33], [13, 38], [28, 33], [29, 38]], face: 'left', headDrop: 3 },
    ],
  },
}

export default skin
