import { b, fv, type Formula } from './types'

const P = [
  fv('x_1', 'x of the first point', 'שיעור x של הנקודה הראשונה', '1'), fv('y_1', 'y of the first point', 'שיעור y של הנקודה הראשונה', '2'),
  fv('x_2', 'x of the second point', 'שיעור x של הנקודה השנייה', '4'), fv('y_2', 'y of the second point', 'שיעור y של הנקודה השנייה', '6'),
]

export const analytic: Formula[] = [
  {
    id: 'slope', category: 'analytic', levels: ['3', '4', '5'],
    title: b('Slope through two points', 'שיפוע ישר דרך שתי נקודות'), desc: b('Undefined for a vertical line (x₁ = x₂).', 'אינו מוגדר לישר אנכי (x₁ = x₂).'),
    equation: 'm = (y_2 - y_1)/(x_2 - x_1)', vars: [fv('m', 'slope', 'שיפוע'), ...P],
    graph: { exprs: ['(1, 2), (4, 6)', 'y = m*x + b'], sliders: { m: [1.333, -5, 5, 0.01], b: [0.667, -8, 8, 0.01] } },
  },
  {
    id: 'slope-angle', category: 'analytic', levels: ['4', '5'],
    title: b('Slope and angle of inclination', 'שיפוע וזווית הישר'), desc: b('α is measured from the positive x-axis.', 'α נמדדת מהכיוון החיובי של ציר ה־x.'),
    equation: 'm = tan(α)', vars: [fv('m', 'slope', 'שיפוע'), fv('α', 'angle with the x-axis', 'הזווית עם ציר x', '45', { angle: true, flat: true })],
    possible: (v, half) => v.α < half * (1 - 1e-12),
  },
  {
    id: 'point-slope', category: 'analytic', levels: ['3', '4', '5'],
    title: b('Line through a point', 'משוואת ישר לפי נקודה ושיפוע'), desc: b('Line of slope m through (x₁, y₁).', 'ישר ששיפועו m העובר בנקודה (x₁, y₁).'),
    equation: 'y - y_1 = m (x - x_1)', insert: 'y - {y_1} = {m}(x - {x_1})',
    vars: [fv('y', 'y on the line', 'שיעור y על הישר', '8'), fv('y_1', 'y of the point', 'שיעור y של הנקודה', '2'), fv('m', 'slope', 'שיפוע', '2'), fv('x', 'x on the line', 'שיעור x על הישר', '4'), fv('x_1', 'x of the point', 'שיעור x של הנקודה', '1')],
    graph: { exprs: ['y = m*(x - h) + k', '(h, k)'], sliders: { m: [2, -5, 5, 0.1], h: [1, -8, 8, 0.1], k: [2, -8, 8, 0.1] } },
  },
  {
    id: 'slope-intercept', category: 'analytic', levels: ['3', '4', '5'],
    title: b('Slope–intercept form', 'משוואת ישר מפורשת'), desc: b('b is where the line crosses the y-axis.', 'b הוא נקודת החיתוך עם ציר ה־y.'),
    equation: 'y = m x + b', insert: 'y = {m}x + {b}',
    vars: [fv('y', 'y on the line', 'שיעור y על הישר'), fv('m', 'slope', 'שיפוע', '2'), fv('x', 'x on the line', 'שיעור x על הישר', '3'), fv('b', 'y-intercept', 'חיתוך עם ציר y', '-1')],
    graph: { exprs: ['y = m*x + b'], sliders: { m: [2, -5, 5, 0.1], b: [-1, -8, 8, 0.1] } },
  },
  {
    id: 'distance', category: 'analytic', levels: ['3', '4', '5'],
    title: b('Distance between two points', 'מרחק בין שתי נקודות'), desc: b('Pythagoras on the coordinate grid.', 'משפט פיתגורס במערכת הצירים.'),
    equation: 'd = sqrt((x_2 - x_1)^2 + (y_2 - y_1)^2)', vars: [fv('d', 'distance', 'מרחק', undefined, { min: 0 }), ...P],
    graph: { exprs: ['(1, 2), (4, 6)'] },
  },
  {
    id: 'midpoint-x', category: 'analytic', levels: ['3', '4', '5'],
    title: b('Midpoint of a segment', 'אמצע קטע'), desc: b('Average each coordinate; the y formula is identical.', 'ממוצע השיעורים; הנוסחה ל־y זהה.'),
    latex: 'x_{M}=\\frac{x_1+x_2}{2},\\quad y_{M}=\\frac{y_1+y_2}{2}', equation: 'x_M = (x_1 + x_2)/2',
    vars: [fv('x_M', 'x of the midpoint', 'שיעור x של האמצע'), P[0], P[2]],
  },
  {
    id: 'parallel', category: 'analytic', levels: ['3', '4', '5'],
    title: b('Parallel lines', 'ישרים מקבילים'), desc: b('Equal slopes, different intercepts.', 'שיפועים שווים, נקודות חיתוך שונות עם ציר y.'),
    equation: 'm_1 = m_2', vars: [fv('m_1', 'first slope', 'שיפוע הישר הראשון'), fv('m_2', 'second slope', 'שיפוע הישר השני', '3')],
    graph: { exprs: ['y = m*x + b', 'y = m*x + c'], sliders: { m: [1, -5, 5, 0.1], b: [2, -8, 8, 0.1], c: [-2, -8, 8, 0.1] } },
  },
  {
    id: 'perpendicular', category: 'analytic', levels: ['4', '5'],
    title: b('Perpendicular lines', 'ישרים מאונכים'), desc: b('Holds when neither line is vertical.', 'נכון כאשר אף אחד מהישרים אינו אנכי.'),
    equation: 'm_1 m_2 = -1', vars: [fv('m_1', 'first slope', 'שיפוע הישר הראשון', '-0.5'), fv('m_2', 'second slope', 'שיפוע הישר השני', '2')],
    graph: { exprs: ['y = m*x', 'y = -x/m'], sliders: { m: [2, 0.2, 5, 0.1] } },
  },
  {
    id: 'point-line-distance', category: 'analytic', levels: ['5'],
    title: b('Distance from a point to a line', 'מרחק נקודה מישר'), desc: b('Line Ax + By + C = 0, point (x₀, y₀).', 'הישר Ax + By + C = 0 והנקודה (x₀, y₀).'),
    equation: 'd = abs(A x_0 + B y_0 + C)/sqrt(A^2 + B^2)',
    vars: [fv('d', 'distance', 'מרחק', undefined, { min: 0 }), fv('A', 'coefficient of x', 'המקדם של x', '3'), fv('x_0', 'x of the point', 'שיעור x של הנקודה', '5'), fv('B', 'coefficient of y', 'המקדם של y', '4'), fv('y_0', 'y of the point', 'שיעור y של הנקודה', '2'), fv('C', 'constant', 'האיבר החופשי', '-3')],
  },
  {
    id: 'circle', category: 'analytic', levels: ['4', '5'],
    title: b('Equation of a circle', 'משוואת המעגל'), desc: b('Centre (a, b) and radius R.', 'מרכז (a, b) ורדיוס R.'),
    equation: '(x - a)^2 + (y - b)^2 = R^2', insert: '(x - {a})^2 + (y - {b})^2 = {R}^2',
    vars: [fv('x', 'x on the circle', 'שיעור x על המעגל', '5'), fv('a', 'centre x', 'שיעור x של המרכז', '2'), fv('y', 'y on the circle', 'שיעור y על המעגל', '7'), fv('b', 'centre y', 'שיעור y של המרכז', '3'), fv('R', 'radius', 'רדיוס', '5', { min: 0, open: true })],
    graph: { exprs: ['(x - a)^2 + (y - b)^2 = R^2'], sliders: { a: [1, -8, 8, 0.1], b: [1, -8, 8, 0.1], R: [3, 0.1, 8, 0.1] } }, tags: ['מעגל'],
  },
  {
    id: 'circle-tangent', category: 'analytic', levels: ['4', '5'],
    title: b('Tangent to a circle', 'משיק למעגל'), desc: b('Touches the circle at (x₀, y₀); perpendicular to the radius.', 'משיק בנקודה (x₀, y₀); מאונך לרדיוס.'),
    latex: '(x_0-a)(x-a)+(y_0-b)(y-b)=R^{2}', insert: '({x_0} - {a})*(x - {a}) + ({y_0} - {b})*(y - {b}) = {R}^2',
    vars: [fv('x_0', 'x of the tangency point', 'שיעור x של נקודת ההשקה'), fv('y_0', 'y of the tangency point', 'שיעור y של נקודת ההשקה'), fv('a', 'centre x', 'שיעור x של המרכז'), fv('b', 'centre y', 'שיעור y של המרכז'), fv('R', 'radius', 'רדיוס')],
    graph: { exprs: ['x^2 + y^2 = 25', '3x + 4y = 25', '(3, 4)'], view: [-10, 14] },
  },
  {
    id: 'ellipse', category: 'analytic', levels: ['5', 'ext'],
    title: b('Ellipse', 'אליפסה'), desc: b('Semi-axes a and b; foci at (±c, 0) with c² = a² − b² when a > b.', 'חצאי צירים a ו־b; מוקדים (±c, 0) כאשר c² = a² − b² ו־a > b.'),
    equation: 'x^2/a^2 + y^2/b^2 = 1', insert: 'x^2/{a}^2 + y^2/{b}^2 = 1',
    vars: [fv('x', 'x on the ellipse', 'שיעור x על האליפסה', '3'), fv('a', 'semi-axis along x', 'חצי הציר בכיוון x', '5', { min: 0, open: true }), fv('y', 'y on the ellipse', 'שיעור y על האליפסה', '3.2'), fv('b', 'semi-axis along y', 'חצי הציר בכיוון y', '4', { min: 0, open: true })],
    graph: { exprs: ['x^2/a^2 + y^2/b^2 = 1'], sliders: { a: [5, 0.5, 8, 0.1], b: [3, 0.5, 8, 0.1] } }, tags: ['conic', 'מקום גאומטרי'],
  },
  {
    id: 'parabola-focus', category: 'analytic', levels: ['5', 'ext'],
    title: b('Parabola as a locus', 'פרבולה כמקום גאומטרי'), desc: b('Points equidistant from the focus (p/2, 0) and the line x = −p/2.', 'נקודות שמרחקן מהמוקד (p/2, 0) שווה למרחקן מהמדריך x = −p/2.'),
    equation: 'y^2 = 2p x', insert: 'y^2 = 2*{p}*x',
    vars: [fv('y', 'y on the parabola', 'שיעור y על הפרבולה', '4'), fv('p', 'parameter', 'הפרמטר', '2'), fv('x', 'x on the parabola', 'שיעור x על הפרבולה', '4')],
    graph: { exprs: ['y^2 = 2*p*x', 'x = -p/2', '(p/2, 0)'], sliders: { p: [2, 0.2, 6, 0.1] } }, tags: ['conic'],
  },
  {
    id: 'hyperbola', category: 'analytic', levels: ['ext'],
    title: b('Hyperbola', 'היפרבולה'), desc: b('Asymptotes y = ±(b/a)x.', 'אסימפטוטות y = ±(b/a)x.'),
    equation: 'x^2/a^2 - y^2/b^2 = 1', insert: 'x^2/{a}^2 - y^2/{b}^2 = 1',
    vars: [fv('x', 'x on the hyperbola', 'שיעור x על ההיפרבולה', '5'), fv('a', 'semi-axis', 'חצי הציר הממשי', '3', { min: 0, open: true }), fv('y', 'y on the hyperbola', 'שיעור y על ההיפרבולה', '4'), fv('b', 'conjugate semi-axis', 'חצי הציר המדומה', '3', { min: 0, open: true })],
    graph: { exprs: ['x^2/a^2 - y^2/b^2 = 1', 'y = b*x/a', 'y = -b*x/a'], sliders: { a: [2, 0.5, 6, 0.1], b: [1.5, 0.5, 6, 0.1] } }, tags: ['conic'],
  },
]
