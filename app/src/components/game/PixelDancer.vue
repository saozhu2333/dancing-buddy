<script setup lang="ts">
import { computed } from 'vue'
import type { Pose } from '../../features/dancer/dance'
import { dancerSkins, defaultDancerSkin, type DancerSkinId } from '../../features/dancer/dancer-skins'
import type { DancerSkin } from '../../features/dancer/skin-types'

const props = withDefaults(defineProps<{ pose: Pose; downcast?: boolean; skinId?: DancerSkinId; duelPlayer?: 1 | 2; glow?: boolean; ghost?: boolean }>(), { skinId: defaultDancerSkin })
const duelColors = {
  1: { accent: '#84aaff', jacket: '#3867d8', jacketShade: '#203c8e', sleeve: '#69a2ff', sleeveShade: '#315baa', hem: '#1c3266', sole: '#6395e8', shirt: '#ddebff' },
  2: { accent: '#76e4ff', jacket: '#168bb7', jacketShade: '#16516f', sleeve: '#55c9f3', sleeveShade: '#217d9d', hem: '#174c71', sole: '#49c8e7', shirt: '#c6f5ff' },
}
const skin = computed(() => dancerSkins[props.skinId])
const palette = computed(() => ({ ...skin.value.colors, ...(props.duelPlayer && duelColors[props.duelPlayer]) }))
function decorations(layer: 'ears' | 'headwear' | 'coat') {
  return (skin.value[layer] ?? []).filter(shape => !shape.when || (shape.when === 'back') === backView.value)
}
function decorationColor(fill: NonNullable<DancerSkin['coat']>[number]['fill']) {
  return fill in palette.value ? palette.value[fill as keyof typeof palette.value] : fill
}
const backView = computed(() => props.pose.view === 'back')
const sideView = computed(() => props.pose.view === 'left' || props.pose.view === 'right')
const facingLeft = computed(() => (props.pose.view ?? props.pose.face) === 'left')
const airborne = computed(() => {
  const [, leftFoot, , rightFoot] = props.pose.legs
  return props.pose.airborne || Math.max(leftFoot[1], rightFoot[1]) < 37
})
const bodyTransform = computed(() => {
  const { body: [x, y], rotation = 0 } = props.pose
  if (!rotation && !sideView.value) return
  const width = sideView.value ? .64 : 1
  return `translate(${x} ${y}) rotate(${rotation}) scale(${width} 1) translate(${-x} ${-y})`
})
type Point = [number, number]

function pixels(points: Point[], size: number) {
  const rectangles: string[] = []
  const half = Math.floor(size / 2)
  for (let index = 1; index < points.length; index++) {
    const [x, y] = points[index - 1]
    const [endX, endY] = points[index]
    const distance = Math.max(1, Math.abs(endX - x), Math.abs(endY - y))
    for (let step = 0; step <= distance; step++) {
      const px = Math.round(x + (endX - x) * step / distance) - half
      const py = Math.round(y + (endY - y) * step / distance) - half
      rectangles.push(`M${px} ${py}h${size}v${size}h-${size}z`)
    }
  }
  return rectangles.join('')
}

const limbs = computed(() => {
  const { body: [x, y], arms, legs } = props.pose
  return [0, 1].map(side => {
    const direction = side ? 1 : -1
    const hand = arms[side * 2 + 1]
    const foot = legs[side * 2 + 1]
    const arm: Point[] = [[x + 4 * direction, y - 2], arms[side * 2], hand]
    const leg: Point[] = [[x + 2 * direction, y + 4], legs[side * 2], foot]
    return { side, hand, foot, armOutline: pixels(arm, 5), sleeve: pixels(arm, 3), legOutline: pixels(leg, 5), pant: pixels(leg, 3) }
  })
})
</script>

<template>
  <svg class="pixel-dancer" viewBox="0 0 44 43" shape-rendering="crispEdges"
    aria-hidden="true" focusable="false" :data-downcast="downcast || undefined" :data-skin="skinId"
    :data-view="pose.view" :data-rotation="pose.rotation" :data-duel-player="duelPlayer"
    :style="glow ? { '--limb-glow': palette.accent } : undefined">
    <path v-if="!ghost" :d="airborne ? 'M15 40h14v1H15zM18 41h8v1h-8z' : 'M10 40h24v1H10zM14 41h16v1H14z'"
      :fill="palette.accent" :opacity="airborne ? .25 : .4"/>
    <g class="dancer-body" :transform="bodyTransform">
      <g v-for="limb in limbs" :key="limb.side">
        <path :d="limb.legOutline" fill="#120d20"/>
        <path :d="limb.pant" :fill="limb.side ? palette.pantsShade : palette.pants"/>
        <path :d="limb.armOutline" fill="#120d20"/>
        <path :d="limb.sleeve" :fill="limb.side ? palette.sleeveShade : palette.sleeve"/>
        <rect :x="limb.hand[0] - 2" :y="limb.hand[1] - 2" width="5" height="5" fill="#120d20"/>
        <rect :class="{ 'limb-glow': glow }" :x="limb.hand[0] - 1" :y="limb.hand[1] - 1" width="3" height="3" :fill="palette.skin"/>
        <rect :x="limb.foot[0] - 3" :y="limb.foot[1] - 1" width="7" height="4" fill="#120d20"/>
        <rect :class="{ 'limb-glow': glow }" :x="limb.foot[0] - 2" :y="limb.foot[1] - 1" width="5" height="2" :fill="palette.shoes"/>
        <rect :x="limb.foot[0] - 2" :y="limb.foot[1] + 1" width="5" height="1" :fill="palette.sole"/>
      </g>
      <g :transform="`translate(${pose.body[0]} ${pose.body[1]})`">
        <path d="M-4-5h8v1h2V5H4v2h-8V5h-2v-9h2z" fill="#120d20"/>
        <path d="M-4-4h8v1h1V4H3v2h-6V4h-2v-7h1z" :fill="palette.jacket"/>
        <path d="M2-3h3v7H3v2H2z" :fill="palette.jacketShade"/>
        <path v-if="backView" d="M-4-3h8v1h-3v5h-2v-5h-3z" :fill="palette.accent"/>
        <path v-else d="M-1-3h3v7h-3z" :fill="palette.shirt"/>
        <path d="M-4 4h8v2h-8z" :fill="palette.hem"/>
        <path v-for="shape in decorations('coat')" :key="shape.d" :d="shape.d" :fill="decorationColor(shape.fill)" :opacity="shape.opacity"/>
        <g :transform="`translate(${facingLeft ? -1 : pose.view === 'right' || pose.face === 'right' ? 1 : 0} ${pose.headDrop ?? 0})`">
          <g v-if="duelPlayer === 2">
            <path d="M-6-14h2v-2h8v1h2v3H-6z" :fill="palette.accent"/>
            <path d="M-2-16v-2h2v2H2v1h-4z" fill="#e3faff"/>
          </g>
          <g v-else>
            <path v-for="shape in decorations('ears')" :key="shape.d" :d="shape.d" :fill="decorationColor(shape.fill)" :opacity="shape.opacity"/>
          </g>
          <path d="M-5-14H5v2h2v7H5v2H-5v-2h-2v-7h2z" fill="#120d20"/>
          <path d="M-4-12H4v1h1v5H4v2h-8v-2h-1v-5h1z" :fill="backView ? palette.hair : palette.skin"/>
          <path v-if="backView" d="M-5-12h10v7H3v1h-6v-1h-2z" :fill="palette.hair"/>
          <path v-else d="M-5-12h1v-1h8v1h2v3H2v-1H-2v1h-4z" :fill="palette.hair"/>
          <path d="M-3-13h6v1h-6z" :fill="palette.hairLight"/>
          <path d="M-7-10h2v5h-2zM5-10h2v5H5z" :fill="palette.accent"/>
          <g v-if="duelPlayer === 1">
            <path d="M-7-13h2v-2h10v2h2v3H-7z" :fill="palette.jacket"/>
            <path d="M-1-15h2v4h-2z" fill="#e6edff"/>
            <path v-if="!backView" d="M-5-10h10v2H-5z" :fill="palette.accent"/>
          </g>
          <g v-else>
            <path v-for="shape in decorations('headwear')" :key="shape.d" :d="shape.d" :fill="decorationColor(shape.fill)" :opacity="shape.opacity"/>
          </g>
          <path v-if="backView" d="M-3-6h6v1h-6z" :fill="palette.hairLight"/>
          <path v-else-if="sideView" :d="facingLeft ? 'M-4-8h1v2h-1zM-5-5h2v1h-2z' : 'M3-8h1v2H3zM3-5h2v1H3z'" fill="#372044"/>
          <path v-else-if="downcast" d="M-3-8h1v1h2v1h-2v-1h-1zM4-8H3v1H1v1h2v-1h1zM0-5h2v1h1v1H2v-1H0v1h-1v-1h1z" fill="#573647"/>
          <path v-else d="M-2-8h1v2h-1zM2-8h1v2H2zM0-5h2v1H0z" fill="#372044"/>
        </g>
      </g>
    </g>
  </svg>
</template>

<style scoped>
.limb-glow { filter: drop-shadow(0 0 1.2px var(--limb-glow)); }
</style>
