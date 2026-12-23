import type { AngleMode } from '@/engine/exact'
import type { Domain } from '@/engine/formulaSolver'

export type Level = '3' | '4' | '5' | 'ext'
export type Category = 'algebra' | 'analytic' | 'trig' | 'sequences' | 'calculus' | 'probability' | 'geometry' | 'vectors' | 'complex' | 'custom'
export interface Bi { en: string; he: string }

export interface FormulaVar extends Domain {
  name: string
  /** min and max themselves are not allowed: a side of 0 is no side. */
  open?: boolean
  /** May be negative but not 0, such as the ratio of a geometric sequence. */
  nonzero?: boolean
  /** An angle that may also be 0 or a straight angle, such as the one between parallel vectors. */
  flat?: boolean
  en: string
  he: string
  /** Worked-example value; also what the test-suite solves against. */
  sample?: string
}

export interface GraphPreset {
  exprs: string[]
  /** name → [value, min, max, step] */
  sliders?: Record<string, [number, number, number, number]>
  angle?: AngleMode
  /** [xMin, xMax]; the y range follows from the aspect ratio. */
  view?: [number, number]
  /** Shade ∫ under the first expression. */
  integral?: [number, number]
  /** Shade the area between the first two expressions. */
  between?: [number, number]
  derivative?: boolean
  tangent?: number
}

export interface Formula {
  id: string
  category: Category
  levels: Level[]
  title: Bi
  desc: Bi
  /** Display override; by default the equation itself is typeset. */
  latex?: string
  /** Present when the formula can be solved for its variables. */
  equation?: string
  /** The same relation written so that this unknown appears once, for exact working and no missed solutions. */
  rearranged?: Record<string, string>
  /** What the equation alone cannot say, e.g. that two angles of a triangle leave room for a third. `half` is a straight angle in the current unit. */
  possible?: (v: Record<string, number>, half: number) => boolean
  vars: FormulaVar[]
  /** Click-to-edit template; {name} marks a blank. Derived from the equation when omitted. */
  insert?: string
  graph?: GraphPreset
  tags?: string[]
}

export const b = (en: string, he: string): Bi => ({ en, he })
export const fv = (name: string, en: string, he: string, sample?: string, domain: Omit<FormulaVar, 'name' | 'en' | 'he' | 'sample'> = {}): FormulaVar => ({ name, en, he, sample, ...domain })
