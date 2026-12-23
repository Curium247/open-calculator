import type { Span } from './ast'

export const ERROR_CODES = [
  'UNMATCHED_OPEN', 'UNMATCHED_CLOSE', 'DIV_ZERO', 'NEG_ROOT', 'LOG_DOMAIN', 'LOG_BASE', 'INV_TRIG_DOMAIN',
  'TRIG_UNDEFINED', 'UNDEFINED_VAR', 'MISSING_OPERAND', 'TRAILING_OPERATOR', 'DOUBLE_OPERATOR', 'CIRCULAR',
  'MATRIX_DIM', 'MATRIX_SINGULAR', 'MATRIX_TYPE', 'SYNTAX', 'EMPTY', 'EMPTY_SLOT', 'FACTORIAL_DOMAIN', 'COMB_DOMAIN',
  'ARG_COUNT', 'POWER_UNDEFINED', 'OVERFLOW', 'NO_CONVERGE', 'BAD_BINDER', 'NOT_A_NUMBER', 'READONLY_CONSTANT',
  'NO_SOLUTION', 'TOO_MANY_UNKNOWNS',
] as const
export type ErrorCode = (typeof ERROR_CODES)[number]

export const WARNING_CODES = [
  'RAD_LOOKS_DEG', 'DEG_LOOKS_RAD', 'PLOT_IN_DEG', 'CALCULUS_IN_DEG', 'EQ_MISSING_SIDE', 'CONSTANT_PLOT', 'PERCENT_OF', 'DOUBLE_EQUALS', 'SLASH_IMPLICIT', 'E_LOOKS_SCI',
] as const
export type WarningCode = (typeof WARNING_CODES)[number]

export type FixAction =
  | { type: 'replace'; start: number; end: number; text: string }
  | { type: 'define'; name: string }
  | { type: 'complex' }
  | { type: 'angle'; mode: 'DEG' | 'RAD' }

/** labelKey indexes into the i18n `fix` table; params fill {placeholders}. */
export interface QuickFix {
  labelKey: FixKey
  params?: Record<string, string>
  action: FixAction
}

export const FIX_KEYS = [
  'addClose', 'removeClose', 'addOpen', 'insertTimes', 'define', 'complex', 'toDeg', 'toRad', 'removeOp',
  'keepFirst', 'keepLast', 'insertDeg', 'addYEquals', 'singleEquals', 'removeChar', 'groupDenominator', 'fillSlot', 'sciNotation',
] as const
export type FixKey = (typeof FIX_KEYS)[number]

export interface Diagnostic {
  severity: 'error' | 'warning'
  code: ErrorCode | WarningCode
  span: Span
  params: Record<string, string>
  fixes: QuickFix[]
}

export class CalcError extends Error {
  constructor(
    readonly code: ErrorCode,
    readonly span: Span = { start: 0, end: 0 },
    readonly params: Record<string, string> = {},
    readonly fixes: QuickFix[] = [],
  ) {
    super(code)
    this.name = 'CalcError'
  }

  toDiagnostic(): Diagnostic {
    return { severity: 'error', code: this.code, span: this.span, params: this.params, fixes: this.fixes }
  }
}
