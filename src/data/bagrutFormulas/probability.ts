import { b, fv, type Formula } from './types'

const p01 = { min: 0, max: 1 }
const int0 = { min: 0, integer: true }

export const probability: Formula[] = [
  {
    id: 'mean', category: 'probability', levels: ['3', '4', '5'], tags: ['average', 'ממוצע'],
    title: b('Mean', 'ממוצע'), desc: b('Sum of the values divided by how many there are.', 'סכום הערכים חלקי מספרם.'),
    latex: '\\bar{x}=\\frac{x_1+x_2+\\dots+x_n}{n}', equation: 'M = S/n',
    vars: [fv('M', 'mean', 'ממוצע'), fv('S', 'sum of the values', 'סכום הערכים', '340'), fv('n', 'number of values', 'מספר הערכים', '4', { min: 1, integer: true })],
  },
  {
    id: 'weighted-mean', category: 'probability', levels: ['3', '4', '5'], tags: ['ממוצע משוקלל'],
    title: b('Weighted mean', 'ממוצע משוקלל'), desc: b('Two groups of sizes f₁ and f₂.', 'שתי קבוצות בגדלים f₁ ו־f₂.'),
    equation: 'M = (x_1 f_1 + x_2 f_2)/(f_1 + f_2)',
    vars: [fv('M', 'overall mean', 'הממוצע הכולל'), fv('x_1', 'first mean', 'ממוצע הקבוצה הראשונה', '80'), fv('f_1', 'first size', 'גודל הקבוצה הראשונה', '20', { min: 0 }), fv('x_2', 'second mean', 'ממוצע הקבוצה השנייה', '90'), fv('f_2', 'second size', 'גודל הקבוצה השנייה', '30', { min: 0 })],
  },
  {
    id: 'median-mode', category: 'probability', levels: ['3', '4', '5'], tags: ['חציון', 'שכיח'],
    title: b('Median and mode', 'חציון ושכיח'), desc: b('Median: the middle of the sorted data (average the two middle values when n is even). Mode: the most frequent value.', 'חציון: הערך האמצעי בנתונים ממוינים (ממוצע שני האמצעיים כאשר n זוגי). שכיח: הערך הנפוץ ביותר.'),
    latex: '\\text{Me}=\\begin{cases}x_{\\frac{n+1}{2}}&n=1,3,5,\\dots\\\\[0.6em] \\frac{x_{n/2}+x_{n/2+1}}{2}&n=2,4,6,\\dots\\end{cases}', insert: '({x_1} + {x_2})/2',
    vars: [fv('x_1', 'lower middle value', 'הערך האמצעי הנמוך'), fv('x_2', 'upper middle value', 'הערך האמצעי הגבוה')],
  },
  {
    id: 'variance', category: 'probability', levels: ['3', '4', '5'], tags: ['שונות', 'סטיית תקן'],
    title: b('Variance and standard deviation', 'שונות וסטיית תקן'), desc: b('Average squared distance from the mean; its square root is σ.', 'ממוצע ריבועי הסטיות מהממוצע; השורש שלה הוא σ.'),
    latex: '\\sigma=\\sqrt{\\frac{1}{n}\\sum_{i=1}^{n}(x_i-\\bar{x})^{2}}', insert: 'sqrt((({x_1} - {m})^2 + ({x_2} - {m})^2 + ({x_3} - {m})^2)/3)',
    vars: [fv('x_1', 'first value', 'ערך ראשון'), fv('x_2', 'second value', 'ערך שני'), fv('x_3', 'third value', 'ערך שלישי'), fv('m', 'mean', 'ממוצע')],
  },
  {
    id: 'z-score', category: 'probability', levels: ['3', '4', '5'], tags: ['normal', 'ציון תקן', 'התפלגות נורמלית'],
    title: b('Standard score (z)', 'ציון תקן'), desc: b('How many standard deviations x lies from the mean.', 'מספר סטיות התקן שבין x לממוצע.'),
    equation: 'z = (x - μ)/σ', vars: [fv('z', 'standard score', 'ציון תקן'), fv('x', 'value', 'ערך', '85'), fv('μ', 'mean', 'ממוצע', '70'), fv('σ', 'standard deviation', 'סטיית תקן', '10', { min: 0, open: true })],
  },
  {
    id: 'normal-curve', category: 'probability', levels: ['3', '4', '5'], tags: ['bell curve', 'עקומת פעמון', 'התפלגות נורמלית'],
    title: b('Normal distribution', 'התפלגות נורמלית'), desc: b('About 68% lies within 1σ of the mean, 95% within 2σ, 99.7% within 3σ.', 'כ־68% בטווח סטיית תקן אחת מהממוצע, 95% בטווח שתיים, 99.7% בטווח שלוש.'),
    latex: 'P(a<X<b)=\\Phi\\!\\left(\\frac{b-\\mu}{\\sigma}\\right)-\\Phi\\!\\left(\\frac{a-\\mu}{\\sigma}\\right)', insert: 'normcdf({a}, {b}, {μ}, {σ})',
    vars: [fv('a', 'lower bound', 'גבול תחתון'), fv('b', 'upper bound', 'גבול עליון'), fv('μ', 'mean', 'ממוצע'), fv('σ', 'standard deviation', 'סטיית תקן')],
    graph: { exprs: ['y = normpdf(x, m, k)'], sliders: { m: [0, -5, 5, 0.1], k: [1, 0.2, 4, 0.05] }, integral: [-1, 1], view: [-6, 6] },
  },
  {
    id: 'conditional', category: 'probability', levels: ['4', '5'], tags: ['הסתברות מותנית'],
    title: b('Conditional probability', 'הסתברות מותנית'), desc: b('Probability of A when B is known to have happened.', 'ההסתברות ל־A כאשר ידוע ש־B התרחש.'),
    equation: 'P = I/B', latex: 'P(A|B)=\\frac{P(A\\cap B)}{P(B)}',
    vars: [fv('P', 'P(A|B)', 'P(A|B)', undefined, p01), fv('I', 'P(A∩B)', 'P(A∩B)', '0.12', p01), fv('B', 'P(B)', 'P(B)', '0.4', p01)],
  },
  {
    id: 'bayes', category: 'probability', levels: ['4', '5'], tags: ['בייס', 'הסתברות מותנית'],
    title: b("Bayes' theorem", 'נוסחת בייס'), desc: b('Reverses a conditional probability.', 'היפוך הסתברות מותנית.'),
    equation: 'P = L A/B', possible: (v) => v.B <= v.L * v.A + 1 - v.A + 1e-9, latex: 'P(A|B)=\\frac{P(B|A)\\cdot P(A)}{P(B)}',
    vars: [fv('P', 'P(A|B)', 'P(A|B)', undefined, p01), fv('L', 'P(B|A)', 'P(B|A)', '0.9', p01), fv('A', 'P(A)', 'P(A)', '0.02', p01), fv('B', 'P(B)', 'P(B)', '0.05', p01)],
  },
  {
    id: 'total-probability', category: 'probability', levels: ['4', '5'], tags: ['tree', 'עץ הסתברויות', 'הסתברות שלמה'],
    title: b('Tree rule (total probability)', 'נוסחת ההסתברות השלמה'), desc: b('Multiply along each branch, then add the branches that end in B.', 'כופלים לאורך כל ענף ומחברים את הענפים המסתיימים ב־B.'),
    equation: 'B = A L + (1 - A) K', latex: "P(B)=P(A)P(B|A)+P(\\bar{A})P(B|\\bar{A})",
    vars: [fv('B', 'P(B)', 'P(B)', undefined, p01), fv('A', 'P(A)', 'P(A)', '0.3', p01), fv('L', 'P(B|A)', 'P(B|A)', '0.8', p01), fv('K', 'P(B|not A)', 'P(B|Ā)', '0.1', p01)],
  },
  {
    id: 'union', category: 'probability', levels: ['3', '4', '5'], tags: ['table', 'טבלה דו־ממדית', 'איחוד'],
    title: b('Addition rule', 'הסתברות האיחוד'), desc: b('Subtract the overlap so it is not counted twice.', 'מחסרים את החיתוך כדי שלא ייספר פעמיים.'),
    equation: 'U = A + B - I', possible: (v) => v.I <= Math.min(v.A, v.B) + 1e-9, latex: 'P(A\\cup B)=P(A)+P(B)-P(A\\cap B)',
    vars: [fv('U', 'P(A∪B)', 'P(A∪B)', undefined, p01), fv('A', 'P(A)', 'P(A)', '0.5', p01), fv('B', 'P(B)', 'P(B)', '0.4', p01), fv('I', 'P(A∩B)', 'P(A∩B)', '0.2', p01)],
  },
  {
    id: 'binomial', category: 'probability', levels: ['4', '5'], tags: ['bernoulli', 'ברנולי', 'התפלגות בינומית'],
    title: b('Binomial distribution', 'נוסחת ברנולי (התפלגות בינומית)'), desc: b('Exactly k successes in n independent trials.', 'בדיוק k הצלחות ב־n ניסויים בלתי תלויים.'),
    equation: 'P = nCr(n, k) p^k (1 - p)^(n - k)', latex: 'P(X=k)=\\binom{n}{k}p^{k}(1-p)^{n-k}',
    vars: [fv('P', 'P(X = k)', 'P(X = k)', undefined, p01), fv('n', 'number of trials', 'מספר הניסויים', '5', { min: 1, integer: true }), fv('k', 'successes', 'מספר ההצלחות', '2', int0), fv('p', 'success probability', 'הסתברות להצלחה', '0.3', p01)],
  },
  {
    id: 'binomial-mean', category: 'probability', levels: ['5', 'ext'], tags: ['תוחלת'],
    title: b('Binomial mean and deviation', 'תוחלת וסטיית תקן בינומית'), desc: b('Expected number of successes.', 'מספר ההצלחות הצפוי.'),
    equation: 'μ = n p', latex: '\\mu=np,\\quad\\sigma=\\sqrt{np(1-p)}', vars: [fv('μ', 'expected successes', 'תוחלת'), fv('n', 'number of trials', 'מספר הניסויים', '20', { min: 1, integer: true }), fv('p', 'success probability', 'הסתברות להצלחה', '0.25', p01)],
  },
  {
    id: 'combinations', category: 'probability', levels: ['4', '5'], tags: ['קומבינטוריקה', 'צירופים'],
    title: b('Combinations', 'צירופים'), desc: b('Ways to choose k of n when order does not matter.', 'מספר הדרכים לבחור k מתוך n ללא חשיבות לסדר.'),
    equation: 'C = nCr(n, k)', latex: '\\binom{n}{k}=\\frac{n!}{k!\\,(n-k)!}', insert: 'nCr({n}, {k})',
    vars: [fv('C', 'number of choices', 'מספר הבחירות'), fv('n', 'items', 'מספר העצמים', '7', int0), fv('k', 'chosen', 'מספר הנבחרים', '3', int0)],
  },
]
