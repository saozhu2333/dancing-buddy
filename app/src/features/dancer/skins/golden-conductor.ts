import type { DancerSkin } from '../skin-types'
import { spin, somersault, type Pose } from '../shared-motions'

const conductorSweep: Pose[] = [
  { body: [20, 22], arms: [[13, 24], [17, 25], [28, 18], [33, 12]], legs: [[16, 30], [14, 38], [25, 31], [29, 37]], face: 'right' },
  { body: [24, 24], arms: [[17, 27], [20, 28], [32, 23], [38, 25]], legs: [[18, 33], [15, 38], [29, 33], [33, 38]], face: 'right' },
  { body: [24, 22], arms: [[16, 18], [11, 12], [31, 24], [27, 25]], legs: [[19, 31], [15, 37], [28, 30], [30, 38]], face: 'left' },
  { body: [20, 24], arms: [[12, 23], [6, 25], [27, 27], [24, 28]], legs: [[15, 33], [11, 38], [26, 33], [29, 38]], face: 'left' },
]

const royalMarch: Pose[] = [
  { body: [21, 22], arms: [[15, 25], [19, 25], [29, 19], [29, 14]], legs: [[16, 28], [12, 31], [25, 31], [27, 38]] },
  { body: [22, 24], arms: [[14, 25], [14, 30], [30, 25], [30, 30]], legs: [[17, 32], [14, 38], [27, 32], [30, 38]], headDrop: 1 },
  { body: [23, 22], arms: [[15, 19], [15, 14], [29, 25], [25, 25]], legs: [[19, 31], [17, 38], [28, 28], [32, 31]] },
  { body: [22, 24], arms: [[14, 22], [10, 21], [30, 22], [34, 21]], legs: [[17, 32], [14, 38], [27, 32], [30, 38]] },
]

const skin: DancerSkin = {
  name: '鎏金指挥官',
  colors: {
    pants: '#56516e',
    pantsShade: '#302940',
    sleeve: '#8c2449',
    sleeveShade: '#581832',
    jacket: '#56334f',
    jacketShade: '#2e1d36',
    hem: '#f1bc58',
    accent: '#ffd77a',
    shirt: '#f8e4c1',
    shoes: '#ffe5a5',
    sole: '#b98129',
    skin: '#eab98e',
    hair: '#321b30',
    hairLight: '#9d6948'
  },
  headwear: [
    { d: 'M-7-17h3v1h2v-2h4v2h2v-1h3v6H-7z', fill: '#120d20' },
    { d: 'M-6-16h2v2h3v-3h2v3h3v-2h2v4H-6z', fill: 'accent' },
    { d: 'M-1-15h2v2h-2z', fill: '#ae3660', when: 'front' },
  ],
  coat: [
    { d: 'M-4-4h2v1h1v1h2v1h2v1h2v2H2V1H0V0h-2v-1h-2z', fill: 'accent', when: 'front' },
  ],
  stunts: [spin, somersault],
  motion: {
    dance: [conductorSweep, royalMarch],
    critical: [
      { body: [23, 23], arms: [[17, 20], [14, 16], [31, 19], [35, 12]], legs: [[17, 31], [14, 38], [28, 32], [31, 38]], face: 'right' },
      { body: [22, 21], arms: [[14, 18], [9, 13], [30, 18], [35, 13]], legs: [[17, 30], [14, 37], [27, 30], [30, 37]] },
      { body: [21, 25], arms: [[13, 24], [7, 23], [29, 23], [35, 21]], legs: [[15, 33], [12, 38], [28, 33], [31, 38]], headDrop: 3 },
      { body: [22, 23], arms: [[14, 23], [8, 20], [29, 19], [33, 11]], legs: [[16, 32], [13, 38], [28, 32], [31, 38]] },
    ],
    downcast: [
      { body: [21, 24], arms: [[15, 25], [21, 24], [29, 25], [33, 29]], legs: [[16, 32], [15, 38], [26, 32], [30, 38]], face: 'left', headDrop: 2 },
      { body: [20, 27], arms: [[14, 28], [20, 27], [27, 29], [29, 34]], legs: [[15, 31], [12, 37], [24, 35], [28, 38]], face: 'left', headDrop: 5 },
    ],
  },
}

export default skin
