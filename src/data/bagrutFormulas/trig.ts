import { b, fv, type Formula } from './types'

const side = (n: string, en: string, he: string, sample?: string) => fv(n, en, he, sample, { min: 0, open: true })
const TRI = 'triangle'

export const trig: Formula[] = [
  {
    id: 'sin-ratio', category: 'trig', levels: ['3', '4', '5'], tags: ['right triangle', 'משולש ישר זווית'],
    title: b('Sine in a right triangle', 'סינוס במשולש ישר־זווית'), desc: b('Opposite leg over hypotenuse.', 'הניצב שמול הזווית חלקי היתר.'),
    equation: 'sin(α) = a/c', vars: [fv('α', 'acute angle', 'זווית חדה', '30', { acute: true }), side('a', 'opposite leg', 'הניצב שמול הזווית', '5'), side('c', 'hypotenuse', 'היתר', '10')],
  },
  {
    id: 'cos-ratio', category: 'trig', levels: ['3', '4', '5'], tags: ['right triangle', 'משולש ישר זווית'],
    title: b('Cosine in a right triangle', 'קוסינוס במשולש ישר־זווית'), desc: b('Adjacent leg over hypotenuse.', 'הניצב שליד הזווית חלקי היתר.'),
    equation: 'cos(α) = b/c', vars: [fv('α', 'acute angle', 'זווית חדה', '60', { acute: true }), side('b', 'adjacent leg', 'הניצב שליד הזווית', '4'), side('c', 'hypotenuse', 'היתר', '8')],
  },
  {
    id: 'tan-ratio', category: 'trig', levels: ['3', '4', '5'], tags: ['right triangle', 'משולש ישר זווית'],
    title: b('Tangent in a right triangle', 'טנגנס במשולש ישר־זווית'), desc: b('Opposite leg over adjacent leg.', 'הניצב שמול הזווית חלקי הניצב שלידה.'),
    equation: 'tan(α) = a/b', vars: [fv('α', 'acute angle', 'זווית חדה', '45', { acute: true }), side('a', 'opposite leg', 'הניצב שמול הזווית', '7'), side('b', 'adjacent leg', 'הניצב שליד הזווית', '7')],
  },
  {
    id: 'law-of-sines', category: 'trig', levels: ['4', '5'], tags: [TRI, 'משולש'],
    title: b('Law of Sines', 'משפט הסינוסים'), desc: b('In any triangle, each side is proportional to the sine of the angle facing it. Two angles may fit.', 'בכל משולש כל צלע פרופורציונית לסינוס הזווית שמולה. ייתכנו שתי זוויות מתאימות.'),
    equation: 'a/sin(α) = b/sin(β)', possible: (v, half) => v.α + v.β < half * (1 - 1e-9), vars: [side('a', 'side facing α', 'הצלע שמול α', '5'), fv('α', 'angle facing a', 'הזווית שמול a', '30', { angle: true }), side('b', 'side facing β', 'הצלע שמול β', '10'), fv('β', 'angle facing b', 'הזווית שמול b', '90', { angle: true })],
  },
  {
    id: 'circumradius', category: 'trig', levels: ['4', '5'], tags: [TRI],
    title: b('Sines and the circumscribed circle', 'משפט הסינוסים והמעגל החוסם'), desc: b('R is the radius of the circle through the three vertices.', 'R הוא רדיוס המעגל החוסם את המשולש.'),
    equation: 'a/sin(α) = 2R', vars: [side('a', 'side', 'צלע', '6'), fv('α', 'angle facing a', 'הזווית שמול a', '30', { angle: true }), side('R', 'circumradius', 'רדיוס המעגל החוסם', '6')],
  },
  {
    id: 'law-of-cosines', category: 'trig', levels: ['4', '5'], tags: [TRI, 'משולש'],
    title: b('Law of Cosines', 'משפט הקוסינוסים'), desc: b('γ is the angle between sides a and b. Reduces to Pythagoras at 90°.', 'γ היא הזווית שבין הצלעות a ו־b. ב־90° מתקבל משפט פיתגורס.'),
    equation: 'c^2 = a^2 + b^2 - 2a b cos(γ)', vars: [side('c', 'side facing γ', 'הצלע שמול γ', '7'), side('a', 'side', 'צלע', '3'), side('b', 'side', 'צלע', '8'), fv('γ', 'angle between a and b', 'הזווית שבין a ל־b', '60', { angle: true })],
  },
  {
    id: 'triangle-area-sine', category: 'trig', levels: ['4', '5'], tags: [TRI, 'area', 'שטח'],
    title: b('Triangle area from two sides and an angle', 'שטח משולש לפי שתי צלעות והזווית ביניהן'), desc: b('γ is the angle between a and b.', 'γ היא הזווית שבין a ל־b.'),
    equation: 'S = a b sin(γ)/2', latex: 'S=\\frac{1}{2}ab\\sin\\gamma', vars: [side('S', 'area', 'שטח'), side('a', 'side', 'צלע', '6'), side('b', 'side', 'צלע', '8'), fv('γ', 'angle between them', 'הזווית ביניהן', '30', { angle: true })],
  },
  {
    id: 'pythagorean-identity', category: 'trig', levels: ['4', '5'], tags: ['identity', 'זהות'],
    title: b('Pythagorean identity', 'הזהות הטריגונומטרית היסודית'), desc: b('True for every angle.', 'נכונה לכל זווית.'),
    latex: '\\sin^{2}\\alpha+\\cos^{2}\\alpha=1', insert: 'sin({α})^2 + cos({α})^2', vars: [fv('α', 'any angle', 'זווית כלשהי')],
    graph: { exprs: ['y = sin(x)^2', 'y = cos(x)^2', 'y = sin(x)^2 + cos(x)^2'], angle: 'RAD', view: [-7, 7] },
  },
  {
    id: 'tan-identity', category: 'trig', levels: ['4', '5'], tags: ['identity', 'זהות'],
    title: b('Tangent identities', 'זהויות הטנגנס'), desc: b('Valid where cos α ≠ 0.', 'נכונות כאשר cos α ≠ 0.'),
    latex: '\\tan\\alpha=\\frac{\\sin\\alpha}{\\cos\\alpha},\\quad 1+\\tan^{2}\\alpha=\\frac{1}{\\cos^{2}\\alpha}', insert: 'sin({α})/cos({α})', vars: [fv('α', 'angle', 'זווית')],
    graph: { exprs: ['y = tan(x)', 'y = sin(x)', 'y = cos(x)'], angle: 'RAD', view: [-7, 7] },
  },
  {
    id: 'sin-sum', category: 'trig', levels: ['4', '5'], tags: ['identity', 'זהות'],
    title: b('Sine of a sum or difference', 'סינוס של סכום והפרש'), desc: b('Upper signs go together, as do lower signs.', 'הסימנים העליונים הולכים יחד, וכן התחתונים.'),
    latex: '\\sin(\\alpha\\pm\\beta)=\\sin\\alpha\\cos\\beta\\pm\\cos\\alpha\\sin\\beta', insert: 'sin({α})*cos({β}) + cos({α})*sin({β})', vars: [fv('α', 'first angle', 'זווית ראשונה'), fv('β', 'second angle', 'זווית שנייה')],
  },
  {
    id: 'cos-sum', category: 'trig', levels: ['4', '5'], tags: ['identity', 'זהות'],
    title: b('Cosine of a sum or difference', 'קוסינוס של סכום והפרש'), desc: b('Note the opposite sign on the right.', 'שימו לב לסימן ההפוך באגף ימין.'),
    latex: '\\cos(\\alpha\\pm\\beta)=\\cos\\alpha\\cos\\beta\\mp\\sin\\alpha\\sin\\beta', insert: 'cos({α})*cos({β}) - sin({α})*sin({β})', vars: [fv('α', 'first angle', 'זווית ראשונה'), fv('β', 'second angle', 'זווית שנייה')],
  },
  {
    id: 'double-angle-sin', category: 'trig', levels: ['4', '5'], tags: ['identity', 'זהות'],
    title: b('Double angle: sine', 'זווית כפולה: סינוס'), desc: b('A special case of the sum formula.', 'מקרה פרטי של נוסחת הסכום.'),
    latex: '\\sin2\\alpha=2\\sin\\alpha\\cos\\alpha', insert: '2*sin({α})*cos({α})', vars: [fv('α', 'angle', 'זווית')],
    graph: { exprs: ['y = sin(2x)', 'y = 2*sin(x)*cos(x)'], angle: 'RAD', view: [-7, 7] },
  },
  {
    id: 'double-angle-cos', category: 'trig', levels: ['4', '5'], tags: ['identity', 'זהות'],
    title: b('Double angle: cosine', 'זווית כפולה: קוסינוס'), desc: b('Three equivalent forms.', 'שלוש צורות שקולות.'),
    latex: '\\cos2\\alpha=\\cos^{2}\\alpha-\\sin^{2}\\alpha=2\\cos^{2}\\alpha-1=1-2\\sin^{2}\\alpha', insert: 'cos({α})^2 - sin({α})^2', vars: [fv('α', 'angle', 'זווית')],
    graph: { exprs: ['y = cos(2x)', 'y = 1 - 2*sin(x)^2'], angle: 'RAD', view: [-7, 7] },
  },
  {
    id: 'unit-circle', category: 'trig', levels: ['4', '5'], tags: ['מעגל היחידה'],
    title: b('Unit circle', 'מעגל היחידה'), desc: b('The point at angle t is (cos t, sin t). On the graph the angle is called k: press play on k to watch it travel.', 'הנקודה בזווית t היא (cos t, sin t). בגרף הזווית נקראת k: הפעילו את k כדי לראות את הנקודה נעה.'),
    latex: 'x=\\cos t,\\quad y=\\sin t,\\quad x^{2}+y^{2}=1', insert: '(cos({t}))^2 + (sin({t}))^2', vars: [fv('t', 'angle', 'זווית')],
    graph: { exprs: ['x^2 + y^2 = 1', '(cos(k), sin(k))', 'y = tan(k)*x'], sliders: { k: [1, 0, 6.28, 0.02] }, angle: 'RAD', view: [-2.4, 2.4] },
  },
  {
    id: 'deg-rad', category: 'trig', levels: ['4', '5'], tags: ['radian', 'רדיאן'],
    title: b('Degrees to radians', 'מעלות לרדיאנים'), desc: b('180° equals π radians.', '180° שווים ל־π רדיאנים.'),
    equation: 'R = D π/180', vars: [fv('R', 'angle in radians', 'הזווית ברדיאנים'), fv('D', 'angle in degrees', 'הזווית במעלות', '60')],
  },
  {
    id: 'sine-wave', category: 'trig', levels: ['4', '5'], tags: ['amplitude', 'period', 'מחזור', 'משרעת'],
    title: b('General sine wave', 'פונקציית סינוס כללית'), desc: b('Amplitude |a|, period 2π/|b|, vertical shift k.', 'משרעת |a|, מחזור 2π/|b|, הזזה אנכית k.'),
    latex: 'y=a\\sin(bx+c)+k', insert: 'y = {a}*sin({b}x + {c}) + {k}', vars: [fv('a', 'amplitude', 'משרעת'), fv('b', 'frequency', 'תדירות'), fv('c', 'phase', 'מופע'), fv('k', 'vertical shift', 'הזזה אנכית')],
    graph: { exprs: ['y = a*sin(b*x + c) + k'], sliders: { a: [2, -5, 5, 0.1], b: [1, 0.1, 5, 0.1], c: [0, -6.3, 6.3, 0.1], k: [0, -5, 5, 0.1] }, angle: 'RAD', view: [-10, 10] },
  },
]
