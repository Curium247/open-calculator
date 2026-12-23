# Open Calculator

An open-source scientific and graphing calculator for high-school maths. It runs in the browser and as an Android app, works offline, and speaks English and Hebrew.

Click any number, operator or variable **inside a rendered equation** to change it. Results and graphs follow as you go.

![Graphing mode: a parabola with sliders, a tangent line and the area between two curves](docs/graphing.png)

## What it does

**Calculate**
- Textbook-style display as you type, with exact answers (fractions, radicals, π, e) and a decimal toggle
- Trigonometry in degrees, radians or gradians; logarithms, combinatorics, derivatives, integrals, limits and sums
- Equations and inequalities, with worked steps for the common types
- A searchable history. Edit an old line and everything that used its `Ans` updates
- Tools for linear systems, quadratics, matrices (2×2, 3×3), complex numbers and units

**Edit in place**
- Numbers: type, step with ↑ and ↓, drag to scrub, or swap for a variable
- Operators, relations and functions: click to change. Brackets are added where the grouping would otherwise shift
- Variables: click to highlight every use, set a value, or make a slider

**Graph**
- Functions, implicit curves, inequalities, polar, parametric, piecewise and points
- Roots, extrema, inflections, intercepts, asymptotes and intersections, found automatically
- Drag a vertex, a circle's centre or points on a line, and the equation rewrites itself
- Derivatives, tangents, integrals, area between curves, tables, and normal and binomial distributions
- Export to PNG or SVG, or share a link. The graph is stored in the link itself; there is no server

**Learn**
- 117 formulas organised around the Israeli Bagrut (3, 4 and 5 units, plus extended topics), each explained in both languages. Insert one, or, where it applies, graph it or solve it for any of its variables with steps. You can add your own too
- Errors explained in plain language, with one-click fixes, plus gentle warnings such as "this looks like degrees"

**Make it yours**
- Six themes, a custom accent, density, text size and keypad layout
- Full right-to-left interface in Hebrew, with maths always left-to-right
- Named workspaces with JSON import and export

![Standard mode in Hebrew, with the formula library open](docs/hebrew.png)

The formula library follows the general syllabus. It is a study aid, not an official formula sheet, and it does not quote exam codes. Check with your teacher what is allowed in an exam.

## Run it locally

You need Node.js 22.22 or newer (or 24.15+).

```sh
npm install
npm run dev
```

| Command | What it does |
| --- | --- |
| `npm run dev` | Development server |
| `npm test` | Test suite |
| `npm run typecheck` | TypeScript, no output |
| `npm run lint` | ESLint |
| `npm run build` | Production build in `dist/` |
| `npm run preview` | Serve that build locally |

`dist/` is a static site, so any web host will do. When it is served from a sub-path, set `BASE_PATH` at build time, for example `BASE_PATH=/open-calculator/ npm run build`. The included **Deploy to GitHub Pages** workflow does this for you: choose *Settings → Pages → Source: GitHub Actions*, then run it from the Actions tab.

## Android app

The same calculator, packaged with [Capacitor](https://capacitorjs.com) for phones and tablets on Android 8 or newer. It asks for no permissions, not even internet access. Compared with the website, it saves exports through Android's file picker, shares graphs through the share sheet, opens `opencalc://` graph links, and closes panels with the Back button.

**[Download the APK](https://github.com/Curium247/open-calculator/raw/main/downloads/open-calculator-1.1.0-test.apk)** (version 1.1.0, 6.3 MB). Open it on the device and allow installing from this source when Android asks. The same file is on the [Packages page](https://github.com/users/Curium247/packages?repo_name=open-calculator). It is a test build, signed with a debug key: a later version signed with another key cannot be installed over it, and uninstalling deletes what you saved in the app. It has been tested on Android 14 and 16 emulators, not yet on a physical device.

### Build it yourself

You need Node.js 24.15 or newer, JDK 21 and the Android SDK (platform 37), with `ANDROID_HOME` pointing at the SDK.

```sh
npm install
npm run android:apk
```

The APK appears at `android/app/build/outputs/apk/debug/app-debug.apk`. Copy it to a device and open it, or run `adb install` on it. To work in Android Studio instead, run `npm run android:sync` and open the `android/` folder. Run that command again after changing anything in `src/`.

`./gradlew bundleRelease`, run from `android/`, makes a Play Store bundle. To sign it, set `ANDROID_KEYSTORE`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS` and `ANDROID_KEY_PASSWORD`. Keep the key out of the repository. The version comes from `package.json`.

## Keyboard

Just start typing. `Ctrl` is `⌘` on a Mac.

| Key | Action |
| --- | --- |
| `Enter` | Evaluate |
| `↑` `↓` | Browse history |
| `Esc` | Clear, or close a panel |
| `Ctrl` `Z` / `Ctrl` `Y` | Undo / redo |
| `Ctrl` `K` | Command palette |
| `Alt` `G` | Switch between Standard and Graphing |
| `Alt` `S` | Split view (wide screens) |
| `Alt` `D` | Exact ↔ decimal |
| `Alt` `P` | Plot the current expression |
| `Alt` `L` | Formula library |
| `?` | All shortcuts and typing syntax |

## How expressions are read

A few conventions are worth knowing, because calculators disagree about them:

- **Implied multiplication has the same priority as `×`.** `1/2x` means `(1/2)·x`. The app points this out and offers brackets.
- **Powers go right to left**, and bind tighter than a minus sign: `2^3^2 = 512`, `-3^2 = -9`.
- **`200 + 10%` is 220.** After `+` or `-`, a percentage is taken of the number before it. Elsewhere `10%` is `0.1`.
- **The base comes second:** `log(8, 2) = 3` and `root(8, 3) = 2`. A plain `log(x)` is base 10.
- **`0^0` is reported as undefined**, as in most school textbooks.

## How it is built

React, TypeScript and Vite, with Tailwind CSS, Zustand, KaTeX and Framer Motion. Graphs are drawn on a canvas by the app's own renderer.

The parser and exact-arithmetic engine are written for this project, because every token must remember where it came from in the source text for click-to-edit to work. [math.js](https://mathjs.org) supplies numeric routines and [Fraction.js](https://github.com/rawify/Fraction.js) exact fractions. Expressions are walked as a syntax tree and are never run as code: there is no `eval` or `new Function` anywhere.

```
src/
  engine/       parser, evaluation, exact values, solvers, graph maths (no React)
  data/         formula library and units
  store/        application state, saved in the browser
  components/   interface, grouped by feature
  i18n/         English and Hebrew text
  themes/       theme list
android/        Android project: file saving, system bars, icon, device tests
downloads/      The Android test build linked above
tests/          Vitest suites
```

Everything you enter stays on your device, in the browser's or the app's local storage. In the app, Android's own backup includes it if you have that turned on.

## Contributing

Issues and pull requests are welcome. Before opening one, please run `npm run typecheck && npm run lint && npm test`.

- **A formula:** add it to the right file in `src/data/bagrutFormulas/`, with both languages and a sample value for its variables. The tests solve every formula for each of its variables and check the answers against each other.
- **Interface text:** add it to `src/i18n/en.ts` and `src/i18n/he.ts`. A missing translation is a type error.
- **A maths bug:** include the expression, what you expected and what you got. A failing test is even better.

## License

[MIT](LICENSE)
