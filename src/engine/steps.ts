export const STEP_KEYS = [
  'start', 'standardForm', 'identify', 'discriminant', 'discPos', 'discZero', 'discNeg', 'discNegComplex', 'quadFormula',
  'solutions', 'solution', 'collect', 'divideBy', 'noSolution', 'identity', 'numeric', 'factorX',
  'formula', 'subtractBoth', 'addBoth', 'divideBoth', 'multiplyBoth', 'takeRoot', 'takeRootPm', 'squareBoth', 'takeLog', 'exponentiate',
  'inverseTrig', 'negateBoth', 'reciprocal', 'rearranged', 'substitute', 'result', 'supplement', 'rejected', 'isolate',
  'cramerDet', 'cramerX', 'cramerZero', 'derivRule', 'derivResult', 'antideriv', 'newtonLeibniz', 'intervals',
] as const
export type StepKey = (typeof STEP_KEYS)[number]
export interface Step { key: StepKey; params?: Record<string, string>; latex?: string }
