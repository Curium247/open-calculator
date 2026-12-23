/** True only in the bundle built for the Android app. */
export const NATIVE: boolean = import.meta.env.MODE === 'android'

/** The Android bridge. The test is spelled out here so the website's build drops the import altogether. */
export const native = (): Promise<typeof import('./native')> => (import.meta.env.MODE === 'android' ? import('./native') : Promise.reject(new Error('Not running in the Android app')))
