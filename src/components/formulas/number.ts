import { normalizeInput } from '@/engine/tokenizer'

/** In a field for one number, 1e-7 is a power of ten; the engine would read "e − 7" with Euler's number. */
export const numberText = (text: string): string =>
  normalizeInput(text).trim().replace(/(?<![\p{L}\d_.])(\d+\.?\d*|\.\d+)e([+-]?\d+)(?![\p{L}\d_.])/giu, '$1E$2')
