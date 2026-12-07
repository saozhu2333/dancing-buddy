type Point = [x: number, y: number]
type Limbs = [leftJoint: Point, leftEnd: Point, rightJoint: Point, rightEnd: Point]

export type Pose = {
  body: Point
  arms: Limbs
  legs: Limbs
  face?: 'left' | 'right'
  view?: 'left' | 'right' | 'back'
  rotation?: number
  airborne?: boolean
  headDrop?: number
}

export const idlePose: Pose = {
  body: [22, 23],
  arms: [[14, 26], [14, 30], [30, 26], [30, 30]],
  legs: [[18, 33], [17, 38], [26, 33], [27, 38]],
}

export const spin: Pose[] = [
  { body: [21, 23], arms: [[14, 25], [17, 27], [29, 21], [34, 18]], legs: [[18, 32], [18, 38], [25, 31], [28, 35]] },
  { body: [22, 22], arms: [[14, 23], [19, 26], [29, 21], [32, 18]], legs: [[18, 31], [21, 38], [27, 30], [28, 35]], view: 'right' },
  { body: [23, 23], arms: [[16, 24], [19, 26], [29, 24], [26, 27]], legs: [[20, 31], [24, 37], [26, 32], [22, 38]], view: 'back' },
  { body: [24, 22], arms: [[16, 23], [20, 23], [30, 22], [28, 25]], legs: [[21, 31], [24, 38], [27, 31], [24, 36]], view: 'back' },
  { body: [23, 22], arms: [[16, 19], [13, 17], [31, 23], [26, 26]], legs: [[19, 30], [16, 35], [26, 32], [24, 38]], view: 'left' },
  { body: [22, 22], arms: [[13, 19], [8, 18], [31, 23], [35, 24]], legs: [[17, 31], [14, 37], [26, 32], [25, 38]], face: 'left' },
  { body: [22, 24], arms: [[13, 24], [8, 25], [31, 24], [36, 25]], legs: [[16, 33], [13, 38], [28, 33], [30, 38]] },
  idlePose,
]

const tuck: Pose = {
  body: [22, 20], arms: [[16, 23], [18, 27], [28, 23], [26, 27]],
  legs: [[16, 25], [19, 30], [28, 25], [25, 30]], view: 'right', airborne: true, headDrop: 2,
}

export const somersault: Pose[] = [
  { body: [20, 28], arms: [[14, 30], [10, 31], [26, 29], [27, 32]], legs: [[14, 34], [13, 38], [26, 34], [28, 38]], face: 'right', headDrop: 1 },
  { body: [20, 21], arms: [[14, 19], [13, 15], [26, 19], [29, 14]], legs: [[16, 30], [13, 36], [24, 29], [28, 33]], view: 'right', rotation: 22, airborne: true },
  { ...tuck, rotation: 95 },
  { ...tuck, rotation: 180 },
  { ...tuck, rotation: 265 },
  { body: [24, 22], arms: [[17, 20], [14, 19], [30, 19], [33, 16]], legs: [[18, 30], [16, 35], [28, 29], [31, 35]], view: 'right', rotation: 335, airborne: true },
  { body: [25, 27], arms: [[18, 27], [15, 29], [33, 26], [36, 25]], legs: [[18, 34], [16, 38], [31, 33], [32, 38]], face: 'right', headDrop: 1 },
  idlePose,
]

function mirrorPose(pose: Pose): Pose {
  const mirrorPoint = ([x, y]: Point): Point => [44 - x, y]
  const mirrorLimbs = ([leftJoint, leftEnd, rightJoint, rightEnd]: Limbs): Limbs =>
    [mirrorPoint(rightJoint), mirrorPoint(rightEnd), mirrorPoint(leftJoint), mirrorPoint(leftEnd)]
  const view = pose.view === 'left' ? 'right' : pose.view === 'right' ? 'left' : pose.view
  const face = pose.face === 'left' ? 'right' : pose.face === 'right' ? 'left' : undefined
  return { ...pose, view, face, rotation: pose.rotation === undefined ? undefined : -pose.rotation,
    body: mirrorPoint(pose.body), arms: mirrorLimbs(pose.arms), legs: mirrorLimbs(pose.legs) }
}

export const reverseSpin = spin.map(mirrorPose)
export const reverseSomersault = somersault.map(mirrorPose)
export const victoryPose: Pose = {
  body: [22, 22],
  arms: [[15, 17], [12, 11], [29, 17], [32, 11]],
  legs: [[17, 31], [15, 38], [27, 31], [29, 38]],
}

// Shared bonus moves can be added here without changing each skin.
export const sharedDanceMoves: readonly Pose[][] = []
