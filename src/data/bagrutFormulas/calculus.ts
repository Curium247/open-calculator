import { b, fv, type Formula } from './types'

const x0 = fv('a', 'point x₀', 'הנקודה x₀')
const rule = (id: string, title: Formula['title'], desc: Formula['desc'], latex: string, insert: string, exprs: string[], more: Partial<Formula> = {}): Formula => ({
  id, category: 'calculus', levels: ['4', '5'], title, desc, latex, insert, vars: [x0], graph: { exprs, derivative: true, angle: 'RAD' }, tags: ['derivative', 'נגזרת'], ...more,
})

export const calculus: Formula[] = [
  rule('power-rule', b('Power rule', 'נגזרת של חזקה'), b('Works for every real n, including roots and 1/x.', 'נכון לכל n ממשי, כולל שורשים ו־1/x.'), "\\left(x^{n}\\right)'=n\\,x^{n-1}", 'deriv(x^{n}, x, {a})', ['y = x^3'],
    { levels: ['3', '4', '5'], vars: [fv('n', 'exponent', 'המעריך'), x0] }),
  rule('product-rule', b('Product rule', 'נגזרת של מכפלה'), b('Differentiate one factor at a time.', 'גוזרים גורם אחד בכל פעם.'), "(f\\cdot g)'=f'g+fg'", 'deriv(x^2*sin(x), x, {a})', ['y = x*sin(x)']),
  rule('quotient-rule', b('Quotient rule', 'נגזרת של מנה'), b('Valid where g(x) ≠ 0.', 'נכון כאשר g(x) ≠ 0.'), "\\left(\\frac{f}{g}\\right)'=\\frac{f'g-fg'}{g^{2}}", 'deriv(x/(x^2+1), x, {a})', ['y = x/(x^2 + 1)']),
  rule('chain-rule', b('Chain rule', 'כלל השרשרת'), b('Outer derivative times inner derivative.', 'נגזרת חיצונית כפול נגזרת פנימית.'), "\\big(f(g(x))\\big)'=f'(g(x))\\cdot g'(x)", 'deriv((x^2+1)^3, x, {a})', ['y = (x^2 - 1)^3']),
  rule('trig-derivatives', b('Trigonometric derivatives', 'נגזרות טריגונומטריות'), b('With x in radians.', 'כאשר x ברדיאנים.'), "(\\sin x)'=\\cos x,\\;(\\cos x)'=-\\sin x,\\;(\\tan x)'=\\frac{1}{\\cos^{2}x}", 'deriv(sin(x), x, {a})', ['y = sin(x)']),
  rule('exp-derivative', b('Exponential derivatives', 'נגזרות מעריכיות'), b('eˣ is its own derivative.', 'הנגזרת של eˣ היא eˣ.'), "(e^{x})'=e^{x},\\quad (a^{x})'=a^{x}\\ln a", 'deriv(e^x, x, {a})', ['y = e^x']),
  rule('ln-derivative', b('Logarithmic derivatives', 'נגזרות לוגריתמיות'), b('For x > 0.', 'עבור x > 0.'), "(\\ln x)'=\\frac{1}{x},\\quad(\\log_{a}x)'=\\frac{1}{x\\ln a}", 'deriv(ln(x), x, {a})', ['y = ln(x)']),
  {
    id: 'tangent-line', category: 'calculus', levels: ['3', '4', '5'], tags: ['משיק'],
    title: b('Tangent line', 'משוואת המשיק'), desc: b("Touches the curve at x₀ with slope f'(x₀).", "משיק לגרף בנקודה x₀; שיפועו f'(x₀)."),
    latex: "y-f(x_0)=f'(x_0)(x-x_0)", insert: 'deriv(x^2, x, {a})', vars: [x0],
    graph: { exprs: ['y = x^2 - 2x'], tangent: 2, angle: 'RAD' },
  },
  {
    id: 'normal-line', category: 'calculus', levels: ['4', '5'], tags: ['נורמל'],
    title: b('Normal line', 'משוואת הנורמל'), desc: b("Perpendicular to the tangent; needs f'(x₀) ≠ 0.", "מאונך למשיק; דורש f'(x₀) ≠ 0."),
    latex: "y-f(x_0)=-\\frac{1}{f'(x_0)}(x-x_0)", insert: '-1/deriv(x^2, x, {a})', vars: [x0],
    graph: { exprs: ['y = x^2/2', 'y = -(x - k)/k + k^2/2', 'y = k*(x - k) + k^2/2'], sliders: { k: [1, 0.2, 3, 0.05] } },
  },
  {
    id: 'extrema', category: 'calculus', levels: ['3', '4', '5'], tags: ['מקסימום', 'מינימום', 'קיצון'],
    title: b('Local extrema', 'נקודות קיצון'), desc: b("At a turning point f'(x₀) = 0; f'' > 0 means minimum, f'' < 0 means maximum.", "בנקודת קיצון f'(x₀) = 0; אם f'' > 0 מינימום, אם f'' < 0 מקסימום."),
    latex: "f'(x_0)=0,\\quad f''(x_0)\\gtrless 0", insert: 'deriv(x^3 - 3x, x, {a})', vars: [x0], graph: { exprs: ['y = x^3 - 3x'], derivative: true, view: [-5, 5] },
  },
  {
    id: 'inflection', category: 'calculus', levels: ['4', '5'], tags: ['פיתול', 'קעירות'],
    title: b('Inflection points', 'נקודות פיתול'), desc: b("f''(x₀) = 0 is not enough: f'' must also change sign at x₀, so that the concavity flips.", "לא די ש־f''(x₀) = 0: צריך גם ש־f'' תחליף סימן ב־x₀, כלומר שהקעירות תתהפך."),
    latex: "f''(x_0)=0", insert: 'deriv(3x^2 - 6x, x, {a})', vars: [x0], graph: { exprs: ['y = x^3 - 3x^2', 'y = 6x - 6'], view: [-4, 6] },
  },
  {
    id: 'power-integral', category: 'calculus', levels: ['3', '4', '5'], tags: ['integral', 'אינטגרל'],
    title: b('Power rule for integrals', 'אינטגרל של חזקה'), desc: b('For n ≠ −1.', 'עבור n ≠ −1.'),
    latex: '\\int x^{n}dx=\\frac{x^{n+1}}{n+1}+C', insert: 'int(x^{n}, x, {a}, {b})', vars: [fv('n', 'exponent', 'המעריך'), fv('a', 'lower bound', 'גבול תחתון'), fv('b', 'upper bound', 'גבול עליון')],
    graph: { exprs: ['y = x^2'], integral: [0, 2] },
  },
  {
    id: 'basic-integrals', category: 'calculus', levels: ['4', '5'], tags: ['integral', 'אינטגרל'],
    title: b('Common antiderivatives', 'אינטגרלים מיידיים'), desc: b('With x in radians.', 'כאשר x ברדיאנים.'),
    latex: '\\int\\frac{dx}{x}=\\ln|x|+C,\\;\\int e^{x}dx=e^{x}+C,\\;\\int\\cos x\\,dx=\\sin x+C', insert: 'int(1/x, x, {a}, {b})', vars: [fv('a', 'lower bound', 'גבול תחתון'), fv('b', 'upper bound', 'גבול עליון')],
    graph: { exprs: ['y = 1/x'], integral: [1, 3], view: [-1, 6] },
  },
  {
    id: 'definite-integral', category: 'calculus', levels: ['3', '4', '5'], tags: ['integral', 'אינטגרל מסוים', 'שטח'],
    title: b('Fundamental theorem of calculus', 'האינטגרל המסוים'), desc: b("F is any antiderivative of f. Drag the bounds on the graph.", 'F היא פונקציה קדומה של f. גררו את הגבולות בגרף.'),
    latex: '\\int_{a}^{b}f(x)\\,dx=F(b)-F(a)', insert: 'int(x^2 + 1, x, {a}, {b})', vars: [fv('a', 'lower bound', 'גבול תחתון'), fv('b', 'upper bound', 'גבול עליון')],
    graph: { exprs: ['y = -x^2/4 + 3'], integral: [-2, 2] },
  },
  {
    id: 'area-between', category: 'calculus', levels: ['4', '5'], tags: ['integral', 'שטח בין גרפים'],
    title: b('Area between two curves', 'שטח בין שני גרפים'), desc: b('f is the upper curve on [a, b]; split the interval wherever they cross.', 'f היא הפונקציה העליונה בקטע [a, b]; מפצלים בנקודות החיתוך.'),
    latex: 'S=\\int_{a}^{b}\\big(f(x)-g(x)\\big)dx', insert: 'int((x + 2) - x^2, x, {a}, {b})', vars: [fv('a', 'left crossing', 'נקודת חיתוך שמאלית'), fv('b', 'right crossing', 'נקודת חיתוך ימנית')],
    graph: { exprs: ['y = x + 2', 'y = x^2'], between: [-1, 2], view: [-5, 5] },
  },
  {
    id: 'volume-revolution', category: 'calculus', levels: ['5'], tags: ['integral', 'נפח', 'גוף סיבוב'],
    title: b('Volume of revolution about the x-axis', 'נפח גוף סיבוב סביב ציר x'), desc: b('Each slice is a disc of radius f(x).', 'כל פרוסה היא עיגול שרדיוסו f(x).'),
    latex: 'V=\\pi\\int_{a}^{b}f^{2}(x)\\,dx', insert: 'π*int((sqrt(x))^2, x, {a}, {b})', vars: [fv('a', 'lower bound', 'גבול תחתון'), fv('b', 'upper bound', 'גבול עליון')],
    graph: { exprs: ['y = sqrt(x)', 'y = -sqrt(x)'], between: [0, 4], view: [-2, 7] },
  },
  {
    id: 'limit-sin', category: 'calculus', levels: ['ext'], tags: ['limit', 'גבול'],
    title: b('Fundamental trigonometric limit', 'הגבול הטריגונומטרי היסודי'), desc: b('With x in radians.', 'כאשר x ברדיאנים.'),
    latex: '\\lim_{x\\to 0}\\frac{\\sin x}{x}=1', insert: 'lim(sin(x)/x, x, 0)', vars: [], graph: { exprs: ['y = sin(x)/x', 'y = 1'], angle: 'RAD', view: [-12, 12] },
  },
  {
    id: 'limit-e', category: 'calculus', levels: ['ext'], tags: ['limit', 'גבול'],
    title: b('Limit definition of e', 'הגדרת e כגבול'), desc: b('Compounding ever more often.', 'ריבית דריבית בתדירות הולכת וגדלה.'),
    latex: '\\lim_{n\\to\\infty}\\left(1+\\frac{1}{n}\\right)^{n}=e', insert: '(1 + 1/{n})^{n}', vars: [fv('n', 'a large number', 'מספר גדול')], graph: { exprs: ['y = (1 + 1/x)^x', 'y = e'], view: [-1, 30] },
  },
  {
    id: 'limit-rules', category: 'calculus', levels: ['ext'], tags: ['limit', 'גבול'],
    title: b('Limit of a rational function at infinity', 'גבול של פונקציה רציונלית באינסוף'), desc: b('Compare the degrees n (top) and m (bottom).', 'משווים בין מעלת המונה n למעלת המכנה m.'),
    latex: '\\lim_{x\\to\\infty}\\frac{a x^{n}+\\dots}{b x^{m}+\\dots}=\\begin{cases}0&n<m\\\\ \\frac{a}{b}&n=m\\\\ \\pm\\infty&n>m\\end{cases}', insert: 'lim(({a}x^2 + 1)/({b}x^2 - 4), x, ∞)',
    vars: [fv('a', 'leading coefficient (top)', 'מקדם מוביל במונה'), fv('b', 'leading coefficient (bottom)', 'מקדם מוביל במכנה')], graph: { exprs: ['y = (2x^2 + 1)/(x^2 - 4)'] },
  },
]
