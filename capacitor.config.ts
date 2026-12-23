import type { CapacitorConfig } from '@capacitor/cli'

const config: CapacitorConfig = {
  appId: 'io.github.curium247.opencalculator',
  appName: 'Open Calculator',
  webDir: 'dist-android',
  // Tailwind 4 colours need Chrome 111. Older system WebViews get a page that says how to update.
  android: { minWebViewVersion: 111 },
  server: { errorPath: 'unsupported.html' },
  plugins: { SystemBars: { insetsHandling: 'css', initialViewportFitValueHint: 'cover' } },
}

export default config
