import type { DancerSkin } from '../skin-types'
import { reverseSpin, somersault, type Pose } from '../shared-motions'

const recordScratch: Pose[] = [
  { body: [22, 24], arms: [[14, 25], [19, 27], [29, 21], [27, 17]], legs: [[17, 33], [14, 38], [27, 33], [30, 38]], headDrop: 1 },
  { body: [20, 23], arms: [[13, 26], [11, 27], [28, 20], [25, 16]], legs: [[16, 32], [14, 38], [26, 32], [30, 38]], face: 'left' },
  { body: [23, 24], arms: [[16, 20], [18, 17], [31, 25], [25, 27]], legs: [[17, 33], [14, 38], [27, 33], [30, 38]], headDrop: 1 },
  { body: [24, 23], arms: [[16, 20], [19, 16], [31, 26], [33, 27]], legs: [[18, 32], [14, 38], [28, 32], [30, 38]], face: 'right' },
]

const djCue: Pose[] = [
  { body: [21, 24], arms: [[13, 23], [11, 17], [29, 22], [26, 17]], legs: [[16, 33], [15, 38], [26, 31], [30, 36]] },
  { body: [23, 22], arms: [[16, 17], [15, 10], [30, 24], [25, 26]], legs: [[17, 31], [16, 36], [28, 32], [30, 38]] },
  { body: [23, 24], arms: [[15, 22], [18, 17], [31, 23], [33, 17]], legs: [[18, 31], [14, 36], [28, 33], [29, 38]] },
  { body: [21, 22], arms: [[14, 24], [19, 26], [28, 17], [29, 10]], legs: [[16, 32], [14, 38], [27, 31], [28, 36]] },
]

const skin: DancerSkin = {
  name: '落日 DJ',
  colors: {
    pants: '#865519',
    pantsShade: '#543228',
    sleeve: '#ffb252',
    sleeveShade: '#c65a35',
    jacket: '#ff934a',
    jacketShade: '#ac462d',
    hem: '#82382b',
    accent: '#ffdb77',
    shirt: '#fff0ba',
    shoes: '#fff0d9',
    sole: '#f98e49',
    skin: '#bc7d59',
    hair: '#3f252b',
    hairLight: '#934b44'
  },
  headwear: [
    { d: 'M-5-14H5v1h2v2H5v-1H-5v1h-2v-2h2z', fill: 'accent' },
    { d: 'M-7-9h-1v3h1zM7-9h1v3H7z', fill: 'shirt' },
  ],
  stunts: [reverseSpin, somersault],
  motion: {
    dance: [recordScratch, djCue],
    critical: [
      { body: [20, 23], arms: [[13, 22], [15, 17], [28, 25], [34, 26]], legs: [[15, 31], [13, 38], [26, 32], [29, 38]], face: 'right' },
      { body: [24, 22], arms: [[16, 24], [21, 26], [32, 17], [37, 12]], legs: [[18, 31], [14, 38], [29, 29], [33, 33]], face: 'right' },
      { body: [24, 25], arms: [[17, 26], [22, 28], [31, 26], [26, 28]], legs: [[17, 33], [14, 38], [30, 33], [33, 38]], headDrop: 2 },
      { body: [20, 22], arms: [[13, 18], [10, 11], [28, 25], [33, 27]], legs: [[15, 31], [12, 38], [27, 31], [31, 38]], face: 'left' },
    ],
    downcast: [
      { body: [22, 24], arms: [[13, 22], [15, 18], [31, 22], [28, 19]], legs: [[16, 32], [14, 38], [28, 32], [30, 38]], headDrop: 1 },
      { body: [22, 26], arms: [[12, 23], [15, 21], [32, 23], [29, 21]], legs: [[16, 34], [14, 38], [28, 34], [30, 38]], headDrop: 3 },
    ],
  },
}

export default skin
