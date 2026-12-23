import { b, fv, type Formula } from './types'

const n = (sample = '10') => fv('n', 'number of terms', 'מספר האיברים', sample, { min: 1, integer: true })

export const sequences: Formula[] = [
  {
    id: 'arithmetic-term', category: 'sequences', levels: ['3', '4', '5'], tags: ['סדרה חשבונית'],
    title: b('Arithmetic sequence: nth term', 'סדרה חשבונית: האיבר ה־n'), desc: b('Each term adds the same difference d.', 'כל איבר גדול מקודמו באותו הפרש d.'),
    equation: 'a_n = a_1 + (n - 1)d', vars: [fv('a_n', 'nth term', 'האיבר ה־n'), fv('a_1', 'first term', 'האיבר הראשון', '3'), n(), fv('d', 'common difference', 'הפרש הסדרה', '4')],
  },
  {
    id: 'arithmetic-sum', category: 'sequences', levels: ['3', '4', '5'], tags: ['סדרה חשבונית'],
    title: b('Arithmetic sequence: sum', 'סדרה חשבונית: סכום'), desc: b('Sum of the first n terms.', 'סכום n האיברים הראשונים.'),
    equation: 'S_n = n (2a_1 + (n - 1)d)/2', vars: [fv('S_n', 'sum of n terms', 'סכום n איברים'), n(), fv('a_1', 'first term', 'האיבר הראשון', '3'), fv('d', 'common difference', 'הפרש הסדרה', '4')],
  },
  {
    id: 'arithmetic-sum-ends', category: 'sequences', levels: ['3', '4', '5'], tags: ['סדרה חשבונית'],
    title: b('Arithmetic sum from first and last', 'סכום סדרה חשבונית לפי איבר ראשון ואחרון'), desc: b('Average of the ends times the number of terms.', 'ממוצע הקצוות כפול מספר האיברים.'),
    equation: 'S_n = n (a_1 + a_n)/2', vars: [fv('S_n', 'sum of n terms', 'סכום n איברים'), n('12'), fv('a_1', 'first term', 'האיבר הראשון', '2'), fv('a_n', 'last term', 'האיבר האחרון', '35')],
  },
  {
    id: 'geometric-term', category: 'sequences', levels: ['3', '4', '5'], tags: ['סדרה הנדסית'],
    title: b('Geometric sequence: nth term', 'סדרה הנדסית: האיבר ה־n'), desc: b('Each term is multiplied by the same ratio q.', 'כל איבר מתקבל מקודמו בכפל במנה q.'),
    equation: 'a_n = a_1 q^(n - 1)', vars: [fv('a_n', 'nth term', 'האיבר ה־n'), fv('a_1', 'first term', 'האיבר הראשון', '3'), fv('q', 'common ratio', 'מנת הסדרה', '2', { nonzero: true }), n('6')],
  },
  {
    id: 'geometric-sum', category: 'sequences', levels: ['3', '4', '5'], tags: ['סדרה הנדסית'],
    title: b('Geometric sequence: sum', 'סדרה הנדסית: סכום'), desc: b('Sum of the first n terms, q ≠ 1.', 'סכום n האיברים הראשונים, q ≠ 1.'),
    equation: 'S_n = a_1 (q^n - 1)/(q - 1)', vars: [fv('S_n', 'sum of n terms', 'סכום n איברים'), fv('a_1', 'first term', 'האיבר הראשון', '3'), fv('q', 'common ratio', 'מנת הסדרה', '2'), n('5')],
  },
  {
    id: 'geometric-infinite', category: 'sequences', levels: ['4', '5'], tags: ['סדרה הנדסית אינסופית'],
    title: b('Infinite geometric series', 'סדרה הנדסית אינסופית מתכנסת'), desc: b('Converges only when |q| < 1.', 'מתכנסת רק כאשר |q| < 1.'),
    equation: 'S = a_1/(1 - q)', latex: 'S_{\\infty}=\\frac{a_1}{1-q},\\quad |q|<1',
    vars: [fv('S', 'infinite sum', 'הסכום האינסופי'), fv('a_1', 'first term', 'האיבר הראשון', '8'), fv('q', 'common ratio', 'מנת הסדרה', '0.5', { min: -1, max: 1, open: true })],
  },
  {
    id: 'recursion', category: 'sequences', levels: ['4', '5'], tags: ['כלל נסיגה'],
    title: b('Recursive rule', 'כלל נסיגה'), desc: b('Next term from the current one. d = 0 gives a geometric sequence, q = 1 an arithmetic one.', 'האיבר הבא לפי הנוכחי. d = 0 נותן סדרה הנדסית, q = 1 נותן סדרה חשבונית.'),
    equation: 'a_next = q a_n + d', latex: 'a_{n+1}=q\\,a_{n}+d', insert: '{q}*{a_n} + {d}',
    vars: [fv('a_next', 'next term', 'האיבר הבא'), fv('q', 'multiplier', 'הכופל', '1.05'), fv('a_n', 'current term', 'האיבר הנוכחי', '1000'), fv('d', 'added each step', 'תוספת בכל צעד', '200')],
  },
  {
    id: 'sum-squares', category: 'sequences', levels: ['5', 'ext'], tags: ['induction', 'אינדוקציה'],
    title: b('Sum of the first n squares', 'סכום ריבועי המספרים הטבעיים'), desc: b('A classic induction exercise.', 'תרגיל אינדוקציה קלאסי.'),
    equation: 'S = n (n + 1)(2n + 1)/6', latex: '\\sum_{k=1}^{n}k^{2}=\\frac{n(n+1)(2n+1)}{6}', insert: 'sum(k^2, k, 1, {n})',
    vars: [fv('S', 'sum of squares', 'סכום הריבועים'), n()],
  },
]
