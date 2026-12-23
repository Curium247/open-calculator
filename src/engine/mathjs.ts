/**
 * The only place mathjs is imported. We use its numeric kernels (complex, linear
 * algebra, special functions) and never its expression parser.
 */
import {
  absDependencies, acosDependencies, acoshDependencies, addDependencies, argDependencies, asinDependencies,
  asinhDependencies, atanDependencies, atanhDependencies, complexDependencies, cosDependencies, coshDependencies,
  create, detDependencies, divideDependencies, erfDependencies, expDependencies, invDependencies, logDependencies,
  multiplyDependencies, powDependencies, sinDependencies, sinhDependencies, sqrtDependencies, subtractDependencies,
  tanDependencies, tanhDependencies, transposeDependencies,
} from 'mathjs'

export const math = create({
  absDependencies, acosDependencies, acoshDependencies, addDependencies, argDependencies, asinDependencies,
  asinhDependencies, atanDependencies, atanhDependencies, complexDependencies, cosDependencies, coshDependencies,
  detDependencies, divideDependencies, erfDependencies, expDependencies, invDependencies, logDependencies,
  multiplyDependencies, powDependencies, sinDependencies, sinhDependencies, sqrtDependencies, subtractDependencies,
  tanDependencies, tanhDependencies, transposeDependencies,
}, { matrix: 'Array' })
