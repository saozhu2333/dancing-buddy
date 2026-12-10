import type { DancerSkin } from '../skin-types'
import { reverseSpin, reverseSomersault, type Pose } from '../shared-motions'

const orbitGlide: Pose[] = [
  { body: [17, 22], arms: [[11, 25], [7, 26], [25, 20], [31, 20]], legs: [[11, 31], [8, 35], [21, 31], [25, 35]], face: 'right' },
  { body: [21, 19], arms: [[14, 21], [9, 22], [29, 18], [35, 19]], legs: [[15, 28], [12, 32], [26, 29], [24, 33]], face: 'right' },
  { body: [27, 22], arms: [[19, 20], [13, 20], [33, 25], [37, 26]], legs: [[23, 31], [19, 35], [33, 31], [36, 35]], face: 'left' },
  { body: [23, 19], arms: [[15, 18], [9, 19], [30, 21], [35, 22]], legs: [[18, 29], [20, 33], [29, 28], [32, 32]], face: 'left' },
]

const jetLanding: Pose[] = [
  { body: [22, 19], arms: [[14, 21], [10, 25], [30, 21], [34, 25]], legs: [[18, 28], [16, 32], [26, 28], [28, 32]] },
  { body: [22, 22], arms: [[14, 24], [9, 27], [30, 24], [35, 27]], legs: [[17, 31], [15, 36], [27, 31], [29, 36]] },
  { body: [22, 26], arms: [[14, 28], [11, 31], [30, 28], [33, 31]], legs: [[16, 33], [15, 38], [28, 33], [29, 38]], headDrop: 1 },
  { body: [22, 23], arms: [[16, 20], [18, 15], [28, 20], [26, 15]], legs: [[18, 32], [16, 38], [26, 32], [28, 38]] },
]

const bankTurn: Pose[] = [
  { body: [20, 23], arms: [[13, 22], [7, 21], [28, 19], [33, 15]], legs: [[15, 31], [13, 38], [25, 30], [28, 35]], view: 'left' },
  { body: [22, 22], arms: [[15, 19], [9, 18], [29, 19], [35, 18]], legs: [[17, 31], [15, 38], [27, 31], [29, 38]] },
  { body: [24, 23], arms: [[16, 19], [11, 15], [31, 22], [37, 21]], legs: [[19, 30], [16, 35], [29, 31], [31, 38]], view: 'right' },
  { body: [22, 24], arms: [[15, 24], [10, 25], [29, 24], [34, 25]], legs: [[16, 33], [14, 38], [28, 33], [30, 38]] },
]

const thrusterJump: Pose[] = [
  { body: [22, 26], arms: [[15, 28], [12, 31], [29, 28], [32, 31]], legs: [[16, 34], [14, 38], [28, 34], [30, 38]] },
  { body: [22, 19], arms: [[15, 21], [12, 25], [29, 21], [32, 25]], legs: [[18, 27], [20, 31], [26, 27], [24, 31]], airborne: true },
  { body: [22, 18], arms: [[14, 18], [8, 17], [30, 18], [36, 17]], legs: [[17, 26], [14, 32], [27, 26], [30, 32]], airborne: true },
  { body: [22, 25], arms: [[14, 24], [9, 24], [30, 24], [35, 24]], legs: [[15, 34], [13, 38], [29, 34], [31, 38]] },
]

const skin: DancerSkin = {
  name: '星际飞行员',
  colors: {
    pants: '#61789e',
    pantsShade: '#394761',
    sleeve: '#ddeaff',
    sleeveShade: '#889bc4',
    jacket: '#bdcdeb',
    jacketShade: '#687eae',
    hem: '#52648f',
    accent: '#9ce6ff',
    shirt: '#4c5b93',
    shoes: '#eaf5ff',
    sole: '#8cdcff',
    skin: '#f3c6a3',
    hair: '#303f66',
    hairLight: '#8498c9'
  },
  headwear: [
    { d: 'M-4-15h8v1h2v2h1v2H5v-1H-5v1h-2v-2h1v-2h2z', fill: 'shoes' },
    { d: 'M-4-11h8v1h1v4H4v1h-8v-1h-1v-4h1z', fill: 'jacketShade', when: 'back' },
    { d: 'M-4-10h8v1h1v3H4v1h-8v-1h-1v-3h1z', fill: 'accent', when: 'front', opacity: 0.75 },
  ],
  stunts: [reverseSpin, reverseSomersault],
  motion: {
    dance: [orbitGlide, jetLanding, bankTurn, thrusterJump],
    critical: [
      { body: [19, 25], arms: [[13, 27], [9, 30], [26, 23], [32, 18]], legs: [[14, 34], [12, 38], [25, 33], [29, 37]], face: 'right' },
      { body: [24, 18], arms: [[16, 21], [11, 25], [32, 17], [37, 14]], legs: [[18, 26], [14, 30], [27, 27], [23, 32]], face: 'right' },
      { body: [27, 17], arms: [[20, 14], [15, 11], [34, 23], [38, 26]], legs: [[21, 26], [17, 31], [31, 26], [27, 31]], face: 'left' },
      { body: [21, 25], arms: [[14, 26], [8, 29], [28, 26], [34, 29]], legs: [[15, 33], [12, 38], [27, 33], [30, 38]], headDrop: 1 },
    ],
    downcast: [
      { body: [23, 25], arms: [[16, 23], [21, 20], [30, 26], [34, 29]], legs: [[18, 32], [16, 38], [28, 33], [31, 38]], face: 'right', headDrop: 1 },
      { body: [23, 29], arms: [[16, 25], [23, 24], [29, 31], [32, 33]], legs: [[17, 33], [18, 38], [28, 35], [32, 38]], face: 'right', headDrop: 3 },
    ],
  },
}

export default skin
