import type { ErrorCode, FixKey, WarningCode } from '@/engine/errors'
import type { StepKey } from '@/engine/steps'
import type { RuleKey } from '@/engine/symbolic'

type Text = { title: string; why: string }
const errors: Record<ErrorCode | WarningCode, Text> = {
  UNMATCHED_OPEN: { title: 'A bracket is never closed', why: 'The {token} here has no partner, so there is no way to tell where the group ends.' },
  UNMATCHED_CLOSE: { title: 'Extra closing bracket', why: 'This {token} closes a group that was never opened.' },
  DIV_ZERO: { title: 'Division by zero', why: 'The denominator {den} equals 0. No number times 0 gives back the numerator, so the result is undefined.' },
  NEG_ROOT: { title: 'Even root of a negative number', why: 'The value under the root is {value}. Squaring a real number never gives a negative, so there is no real answer.' },
  LOG_DOMAIN: { title: 'Logarithm of zero or a negative', why: 'You asked for a logarithm of {value}. A positive base raised to any power stays positive, so logs only accept numbers above 0.' },
  LOG_BASE: { title: 'Invalid logarithm base', why: 'The base must be positive and different from 1.' },
  INV_TRIG_DOMAIN: { title: 'Outside the range of {fn}', why: '{fn} got {value}, but it only accepts {range}. For example, sine and cosine never leave the interval from −1 to 1.' },
  TRIG_UNDEFINED: { title: '{fn} is undefined at this angle', why: 'At {value} the ratio behind {fn} has a denominator of 0, so its graph has a vertical asymptote there.' },
  UNDEFINED_VAR: { title: '{name} has no value yet', why: 'The calculator needs a number for {name} before it can compute this. Define it, or plot the expression if {name} is meant to vary.' },
  MISSING_OPERAND: { title: 'Something is missing', why: 'An operator or function here has nothing to work on.' },
  TRAILING_OPERATOR: { title: 'The expression ends too early', why: 'There is nothing after {op}. Add a number, or remove the operator.' },
  DOUBLE_OPERATOR: { title: 'Two operators in a row', why: '{ops} has no number between the signs. Keep one of them. (A minus sign may follow another operator, as in 2 × −3.)' },
  CIRCULAR: { title: 'Variables that define each other', why: 'Working out {name} leads back to itself: {path}. Give one of them a plain number to break the loop.' },
  MATRIX_DIM: { title: 'Matrix sizes do not fit', why: 'Sizes here: {detail}. Adding needs equal sizes; multiplying needs as many columns on the left as rows on the right; determinants need a square matrix.' },
  MATRIX_SINGULAR: { title: 'This matrix has no inverse', why: 'Its determinant is 0, which means its rows are not independent.' },
  MATRIX_TYPE: { title: 'Matrices and numbers mixed', why: 'This operation is not defined for {token}.' },
  SYNTAX: { title: "Can't read this part", why: '{token} does not fit here. Check for a typo or a missing operator.' },
  EMPTY: { title: 'Nothing to evaluate', why: 'Type a value first.' },
  EMPTY_SLOT: { title: 'Fill in {name}', why: 'This template still has a blank. Click it in the equation and type a value.' },
  FACTORIAL_DOMAIN: { title: 'Factorial needs a whole number', why: '{value}! is not defined here. Factorials count arrangements, so they take 0, 1, 2, 3, …' },
  COMB_DOMAIN: { title: "Can't choose {k} out of {n}", why: 'Both numbers must be whole and non-negative, and you cannot choose more items than there are.' },
  ARG_COUNT: { title: 'Wrong number of values for {fn}', why: '{fn} takes {expected} value(s), separated by commas, but got {got}.' },
  POWER_UNDEFINED: { title: '0⁰ is undefined', why: '“Anything to the power 0 is 1” and “0 to any power is 0” disagree here, so 0⁰ has no agreed value.' },
  OVERFLOW: { title: 'The number is too large', why: 'The result passes 10³⁰⁸, the largest number the calculator can hold.' },
  NO_CONVERGE: { title: 'No finite answer', why: 'The value does not settle. The function may be undefined inside the interval, or its two sides may approach different values.' },
  BAD_BINDER: { title: 'Name the running variable', why: 'The second value of {fn} must be a letter, such as x or k.' },
  NOT_A_NUMBER: { title: 'This does not give a real number', why: 'The calculation cannot continue with {token}.' },
  READONLY_CONSTANT: { title: '{name} is a fixed constant', why: 'Its value cannot be changed. Choose another letter.' },
  NO_SOLUTION: { title: 'No solution fits', why: 'No allowed value of {name} satisfies the formula with these numbers. Check the inputs.' },
  TOO_MANY_UNKNOWNS: { title: 'Too many unknowns', why: 'One equation can pin down one unknown, but this has {names}. Give values to the others, or use the system solver.' },
  RAD_LOOKS_DEG: { title: 'Did you mean {value}°?', why: 'The calculator is in radians, so {value} means {value} radians, not degrees.' },
  DEG_LOOKS_RAD: { title: 'Did you mean radians?', why: 'The angle inside {fn} uses π, which usually means radians, but the calculator is in degrees.' },
  CALCULUS_IN_DEG: { title: 'Trig calculus usually means radians', why: 'With other units, every derivative and integral of a trig function picks up an extra factor, such as π/180.' },
  PLOT_IN_DEG: { title: 'Angles are not in radians', why: 'One full wave is 360 units wide here, so the curve can look like a flat line.' },
  EQ_MISSING_SIDE: { title: 'One side of the equation is empty', why: 'Write something on both sides of {op}.' },
  CONSTANT_PLOT: { title: 'This is a constant', why: 'There is no x here, so the graph is a horizontal line. Write y = … if that is what you want.' },
  PERCENT_OF: { title: '{pct} was taken from {base}', why: 'After + or −, a percentage means that share of the number before it. Write the percentage in brackets if you want the plain decimal.' },
  DOUBLE_EQUALS: { title: 'One = is enough', why: 'Double == comes from programming. It was read as a single equals sign.' },
  SLASH_IMPLICIT: { title: 'Check the denominator', why: 'This was read as ({left}) times {right}. If {right} belongs in the denominator, add brackets.' },
}
const fixes: Record<FixKey, string> = {
  addClose: 'Add missing {token}', removeClose: 'Remove extra {token}', addOpen: 'Add ( at the start', insertTimes: 'Insert × between {left} and {right}',
  define: 'Define {name}', complex: 'Switch to complex mode', toDeg: 'Switch to degrees', toRad: 'Switch to radians', removeOp: 'Remove {op}',
  keepFirst: 'Keep only {op}', keepLast: 'Keep only {op}', insertDeg: 'Write {value}° instead', addYEquals: 'Write y = …', singleEquals: 'Use a single =',
  removeChar: 'Remove {token}', groupDenominator: 'Put {den} in the denominator', fillSlot: 'Try {name} = 1',
}
const steps: Record<StepKey, string> = {
  start: 'Start with', standardForm: 'Move everything to one side', identify: 'Read off the coefficients', discriminant: 'Compute the discriminant',
  discPos: 'Δ is positive, so there are two different real solutions.', discZero: 'Δ is zero, so both solutions are the same.',
  discNeg: 'Δ is negative, so there is no real solution: the parabola never meets the x-axis.', discNegComplex: 'Δ is negative, so the two solutions are complex conjugates.',
  quadFormula: 'Substitute into the quadratic formula', solutions: 'Solutions', solution: 'Solution', collect: 'Collect the unknown on one side',
  divideBy: 'Divide both sides by {value}', noSolution: 'This can never be true, so there is no solution.', identity: 'Both sides are always equal: every number is a solution.',
  numeric: 'There is no simple rearrangement, so the solutions are found numerically.', factorX: 'Factor out the unknown', formula: 'Formula',
  subtractBoth: 'Subtract the same term from both sides', addBoth: 'Add the same term to both sides', divideBoth: 'Divide both sides by the same factor', multiplyBoth: 'Multiply both sides by the denominator',
  takeRoot: 'Take the root of both sides', takeRootPm: 'Take the root of both sides (two signs are possible)', squareBoth: 'Square both sides', takeLog: 'Take logarithms to bring down the exponent',
  exponentiate: 'Undo the logarithm with a power', inverseTrig: 'Apply the inverse trigonometric function', negateBoth: 'Multiply both sides by −1', reciprocal: 'Swap the unknown with the other side',
  rearranged: 'Rearranged', substitute: 'Substitute the known values', result: 'Result', supplement: 'Two angles in a triangle can share the same sine, so check which one fits your drawing.',
  rejected: 'Other algebraic solutions were discarded because they do not make sense for this quantity.', isolate: 'Isolate the term with the unknown',
  cramerDet: 'Determinant of the coefficients', cramerX: 'Replace the {name} column with the right-hand side', cramerZero: "The determinant is 0, so Cramer's rule gives no single solution.",
  derivRule: '{rule}', derivResult: 'Derivative', antideriv: 'Find an antiderivative', newtonLeibniz: 'Subtract its values at the bounds', intervals: 'Search for solutions between {a} and {b}',
}
const rules: Record<RuleKey, string> = {
  constant: 'Constant', variable: 'Variable', sum: 'Sum rule: differentiate each term', constMul: 'Constant factor stays', product: "Product rule: f'g + fg'",
  quotient: "Quotient rule: (f'g − fg') / g²", power: 'Power rule', chain: 'Chain rule: outer × inner derivative', exp: 'Exponential rule', ln: 'Logarithm rule', trig: 'Trigonometric rule', root: 'Root rule',
}

export const en = {
  errors, fixes, steps, rules,
  app: { name: 'Open Calculator', skip: 'Skip to calculator', offline: 'Ready to work offline' },
  common: { close: 'Close', cancel: 'Cancel', save: 'Save', remove: 'Delete', copy: 'Copy', copied: 'Copied', saved: 'File saved', failed: 'That did not work. Please try again.', storageFull: 'Storage is full, so new changes are not being saved. Delete some history or a workspace.', badLink: 'That link is damaged or incomplete.', reset: 'Reset', add: 'Add', edit: 'Edit', from: 'from', to: 'to', done: 'Done', more: 'More', search: 'Search' },
  mode: { label: 'Calculator mode', standard: 'Standard', graphing: 'Graphing', split: 'Split view' },
  header: { formulas: 'Formulas', tools: 'Tools', settings: 'Settings', workspaces: 'Workspaces', shortcuts: 'Keyboard shortcuts', palette: 'Command palette', undo: 'Undo', redo: 'Redo', angle: 'Angle unit', deg: 'Degrees', rad: 'Radians', grad: 'Gradians', language: 'עברית', history: 'History', variables: 'Variables' },
  calc: {
    input: 'Expression', placeholder: 'Type or tap an expression', display: 'Equation. Click any part to edit it.', toggle: 'Switch between exact and decimal', evaluate: 'Evaluate', plot: 'Plot this equation', steps: 'Show steps',
    curve: 'This describes a curve. Plot it to see it.', yes: 'True', no: 'False', all: 'True for every value', none: 'No solution', noReal: 'No real solution', tryComplex: 'Solve with complex numbers',
    window: 'Solutions between {a} and {b}', assigned: 'Saved as {name}', polar: 'Switch between a+bi and polar form', memory: 'Memory', memHas: 'Memory holds {value}', complexOn: 'Complex mode is on', result: 'Result',
  },
  keys: { functions: 'Functions', numbers: 'Numbers', letters: 'Letters', backspace: 'Backspace', clear: 'Clear', enter: 'Evaluate', ans: 'Previous answer', left: 'Move left', right: 'Move right', more: 'More functions', less: 'Fewer functions', fraction: 'Fraction', power: 'Power', square: 'Square', sqrt: 'Square root', root: 'nth root', abs: 'Absolute value', log: 'Logarithm base 10', logb: 'Logarithm with any base', derivative: 'Derivative at a point', integral: 'Definite integral', sum: 'Sum', comb: 'Combinations', perm: 'Permutations', factorial: 'Factorial', percent: 'Percent', sci: 'Times ten to the power', second: 'Inverse functions', mplus: 'Add to memory', mminus: 'Subtract from memory', mr: 'Recall memory', mc: 'Clear memory', limit: 'Limit', mod: 'Remainder' },
  history: { title: 'History', search: 'Search history', empty: 'Evaluated expressions appear here. Click any number in them to change it.', none: 'Nothing matches your search.', pin: 'Pin', unpin: 'Unpin', latex: 'Copy as LaTeX', text: 'Copy as text', insert: 'Use again', clear: 'Clear history', clearNote: 'Pinned entries stay.', export: 'Export history', md: 'Markdown', csv: 'CSV', tex: 'LaTeX', pinned: 'Pinned only', plot: 'Plot' },
  editor: { number: 'Edit number', increase: 'Increase', decrease: 'Decrease', scrub: 'Drag to change', swap: 'Replace with a variable', operator: 'Change operator', relation: 'Change relation', func: 'Change function', variable: 'Variable {name}', value: 'Value', slider: 'Make a slider', sliderOff: 'Remove slider', fill: 'Value for {name}', blank: 'Fill in the blank', used: 'Appears {n}×', independent: '{name} varies along the graph, so it has no fixed value.', constant: '{name} is a constant.', apply: 'Apply', define: 'Define' },
  vars: { title: 'Variables', add: 'Add variable', name: 'Name', value: 'Value or expression', constants: 'Constants', min: 'Min', max: 'Max', step: 'Step', play: 'Play', pause: 'Pause', slider: 'Slider', remove: 'Delete {name}', usedBy: 'Used in', dependsOn: 'Depends on', unused: 'Not used yet', empty: 'Store values here, then use their names in any equation. Try b = 2a + 1 to link one to another.', insert: 'Insert {name}', input: 'this line', history: 'history', plots: 'graphs', axes: 'x, y, t, r and θ are left free for graphs, so they draw curves instead of holding a value.', problems: { format: 'Use a letter, optionally followed by more letters, digits or a subscript.', constant: 'That name belongs to a constant.', function: 'That name belongs to a function.', taken: 'That name is already in use.' } },
  graph: {
    canvas: 'Graph. Arrow keys move the view, plus and minus zoom.', expressions: 'Equations', table: 'Table', stats: 'Statistics', add: 'Add equation', placeholder: 'y = x^2, x^2 + y^2 = 9, r = 1 + cos(θ)', zoomIn: 'Zoom in', zoomOut: 'Zoom out', home: 'Reset view', box: 'Zoom to a box', lock: 'Equal axis scales', pi: 'Label the x-axis in multiples of π', grid: 'Grid', features: 'Key points', options: 'Graph options', exportAs: 'Export', png: 'PNG image', svg: 'SVG image', transparent: 'Transparent background', share: 'Copy share link', shareLink: 'Share link', shareImage: 'Share image', shared: 'Link copied. It holds your equations and view.', exported: 'Graph saved',
    show: 'Show', hide: 'Hide', remove: 'Delete equation', duplicate: 'Duplicate', inspect: 'Evaluate in Standard', derivative: 'Derivative', tangent: 'Tangent', integral: 'Area', between: 'Area between', pickOther: 'and', at: 'at x₀ =', slope: 'slope', area: 'area', signed: 'integral', needSliders: 'Add sliders for', addAll: 'Add all', unsupported: 'This cannot be drawn as a graph.', clear: 'Clear graph', undefinedHere: 'undefined',
    kinds: { root: 'x-intercept', yIntercept: 'y-intercept', max: 'maximum', min: 'minimum', inflection: 'inflection point', intersection: 'intersection', hole: 'hole' },
    asymptote: 'asymptote', tableOf: 'Table for', start: 'Start', step: 'Step', addRow: 'Add x value', noTable: 'Add an equation of the form y = f(x) to see its table.', removeRow: 'Remove row', copyTable: 'Copy table', handle: { vertex: 'vertex', center: 'centre', radius: 'radius', intercept: 'y-intercept', slope: 'slope', point: 'point', stretch: 'stretch' }, emptyTitle: 'Plot something', emptyBody: 'Type an equation, or start from an example.',
  },
  stats: { off: 'Off', normal: 'Normal', binomial: 'Binomial', mu: 'Mean μ', sigma: 'Deviation σ', lower: 'Lower', upper: 'Upper', probability: 'Probability', z: 'z-scores', n: 'Trials n', p: 'Success p', kFrom: 'From k', kTo: 'To k', mean: 'mean', sd: 'deviation', note: 'Shows a distribution in place of your equations.', within: 'Within {n}σ' },
  formulas: {
    title: 'Formula library', search: 'Search in English or Hebrew', all: 'All', allTopics: 'All topics', insert: 'Insert', graph: 'Graph', solve: 'Solve', unknown: 'Find', solveNow: 'Solve for {name}', example: 'Fill example', legend: 'Variables', none: 'No formulas match. Try another word or level.', count: 'Formulas: {n}', angleNote: 'Angles are in {unit}',
    levels: { '3': '3 Units', '4': '4 Units', '5': '5 Units', ext: 'Extended' }, levelsLong: { '3': '3 Units', '4': '4 Units', '5': '5 Units', ext: 'Extended / college prep' },
    categories: { algebra: 'Algebra', analytic: 'Analytic geometry', trig: 'Trigonometry', sequences: 'Sequences', calculus: 'Calculus', probability: 'Probability & statistics', geometry: 'Geometry', vectors: 'Vectors', complex: 'Complex numbers', custom: 'My formulas' },
    addOwn: 'Add your own', ownTitle: 'Name', ownNote: 'Note', ownEq: 'Formula', ownEqHint: 'For example: E = m*v^2/2', ownTags: 'Tags, separated by commas', ownLevel: 'Level', ownBad: 'The formula has an error. Check the brackets and operators.', ownSaved: 'Formula saved', inserted: 'Fill the highlighted blanks', ownEmpty: 'Formulas you save appear here.',
  },
  helper: { why: 'Why did I get this?', hide: 'Hide explanation', fix: 'Quick fix', warning: 'Check this', via: 'The problem is in the definition of {name}.' },
  settings: {
    title: 'Appearance & settings', theme: 'Theme', accent: 'Accent colour', accentReset: 'Use theme colour', density: 'Density', densities: { compact: 'Compact', comfortable: 'Comfortable', spacious: 'Spacious' }, surface: 'Surface style', surfaces: { crisp: 'Flat crisp', soft: 'Soft rounded', glass: 'Subtle glass' },
    mathSize: 'Equation size', uiScale: 'Interface scale', keypad: 'Keypad', keypads: { full: 'Full scientific', minimal: 'Minimal' }, hand: 'Number pad side', hands: { right: 'Right-handed', left: 'Left-handed' }, motion: 'Animations', motionNote: 'Your system setting for reduced motion is always respected.', sound: 'Key click sound', language: 'Language', calc: 'Calculation', digits: 'Significant digits', complex: 'Complex numbers', complexNote: 'Allows √−1, i and cis θ.', exact: 'Prefer exact results', reset: 'Reset to defaults', resetDone: 'Appearance reset',
    themes: { light: 'Modern Light', obsidian: 'Obsidian Dark', blueprint: 'Blueprint', notebook: 'Warm Notebook', nord: 'Nord Frost', contrast: 'High Contrast' },
  },
  tools: {
    title: 'Tools', solver: 'Equations', matrix: 'Matrices', complex: 'Complex', units: 'Units',
    system: 'System of linear equations', size2: '2 unknowns', size3: '3 unknowns', solve: 'Solve', infinite: 'Infinitely many solutions', none: 'No solution', eq: 'Equation {n}', linearOnly: 'Each equation must be linear in the unknowns.', quad: 'Quadratic equation', quadHint: 'ax² + bx + c = 0',
    det: 'Determinant', inverse: 'Inverse', transpose: 'Transpose', insert: 'Insert into calculator', cell: 'Matrix {m}, row {r}, column {c}', result: 'Result',
    re: 'Real part a', im: 'Imaginary part b', mod: 'Modulus r', arg: 'Argument θ', conj: 'Conjugate', rect: 'Rectangular', polar: 'Polar', number: 'Number z', second: 'Number w', plane: 'Complex plane',
    from: 'From', to: 'To', swap: 'Swap units', amount: 'Amount', kinds: { angle: 'Angle', length: 'Length', area: 'Area', volume: 'Volume', speed: 'Speed', time: 'Time', mass: 'Mass', temperature: 'Temperature' },
  },
  steps_: { title: 'Worked steps', empty: 'Steps appear for equations, inequalities, derivatives and integrals. Try one of these:', of: 'For' },
  work: { title: 'Workspaces', untitled: 'My workspace', create: 'New workspace', copy: 'Duplicate current', name: 'Workspace name', rename: 'Rename', open: 'Open', current: 'Open now', export: 'Export as JSON', import: 'Import from JSON', imported: 'Workspace imported', bad: 'That file is not an Open Calculator workspace.', confirm: 'Delete “{name}”?', note: 'Each workspace keeps its own history, variables and graphs. Everything stays on this device.', items: '{h} lines, {g} graphs' },
  palette: { placeholder: 'Search formulas, commands, themes, variables', empty: 'Nothing found.', actions: 'Commands', formulas: 'Formulas', themes: 'Themes', variables: 'Variables' },
  start: { title: 'Start with an example', quad: 'A quadratic with sliders', quadNote: 'Drag the vertex and watch the equation change', sine: 'sin(x) and its derivative', sineNote: 'With a tangent you can slide', formula: 'Explore a Bagrut formula', formulaNote: 'Law of Cosines, with worked steps', edit: 'Click-to-edit arithmetic', editNote: 'Then click any number in it' },
  shortcuts: {
    title: 'Keyboard shortcuts', groups: { calc: 'Calculator', graph: 'Graph', app: 'Everywhere' },
    enter: 'Evaluate', history: 'Browse history', esc: 'Clear, or close a panel', undo: 'Undo', redo: 'Redo', palette: 'Command palette', mode: 'Switch between Standard and Graphing', split: 'Split view', help: 'Show this list', pan: 'Move the view', zoom: 'Zoom', home: 'Reset view', sd: 'Exact ↔ decimal', plot: 'Plot the current expression', formulas: 'Formula library', syntax: 'Typing maths', syntaxRows: [['sqrt(2), √2', 'Square root'], ['root(8, 3)', 'Cube root'], ['log_2(8)', 'Logarithm base 2'], ['|x - 1|', 'Absolute value'], ['pi, theta, alpha', 'π, θ, α'], ['deriv(x^2, x, 3)', 'Derivative at 3'], ['int(x^2, x, 0, 1)', 'Definite integral'], ['sum(k^2, k, 1, 10)', 'Sum'], ['piecewise(x<0, -x, x^2)', 'Piecewise function'], ['[1,2;3,4]', 'Matrix']] as string[][],
  },
}
type Widen<T> = T extends string ? string : T extends string[][] ? string[][] : { [K in keyof T]: Widen<T[K]> }
export type Dict = Widen<typeof en>
