export type Step = { inputStartMs: number; hitAtMs: number }
export type ChartLevel = { stars: number; steps: Step[] }
export type WordChart = { schemaVersion: 2; levels: ChartLevel[] }
export type DifficultySummary = { stars: number; questionCount: number; answerMs: number }
export const goodWindowMs: number
export const spellingTimes: readonly number[]
export function timeAfterBeat(spellingMs: number): number
export function makeTimedStep(bpm: number, stars: number, hitAtMs: number): Step
export function generateWordChart(song: { bpm: number; offsetMs: number; durationMs: number }): WordChart
export function summarizeWordChart(chart: WordChart | null | undefined): DifficultySummary[]
