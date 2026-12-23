export type UnitKind = 'angle' | 'length' | 'area' | 'volume' | 'speed' | 'time' | 'mass' | 'temperature'
export interface Unit { id: string; symbol: string; en: string; he: string; /** base = value × factor + offset */ factor: number; offset?: number }

const u = (id: string, symbol: string, en: string, he: string, factor: number, offset?: number): Unit => ({ id, symbol, en, he, factor, offset })

export const UNITS: Record<UnitKind, Unit[]> = {
  angle: [u('deg', '°', 'Degrees', 'מעלות', 1), u('rad', 'rad', 'Radians', 'רדיאנים', 180 / Math.PI), u('grad', 'gon', 'Gradians', 'גראד', 0.9), u('turn', 'turn', 'Turns', 'סיבובים', 360), u('arcmin', '′', 'Arcminutes', 'דקות קשת', 1 / 60), u('arcsec', '″', 'Arcseconds', 'שניות קשת', 1 / 3600)],
  length: [u('mm', 'mm', 'Millimetres', 'מילימטרים', 0.001), u('cm', 'cm', 'Centimetres', 'סנטימטרים', 0.01), u('m', 'm', 'Metres', 'מטרים', 1), u('km', 'km', 'Kilometres', 'קילומטרים', 1000), u('in', 'in', 'Inches', 'אינצ׳ים', 0.0254), u('ft', 'ft', 'Feet', 'רגליים', 0.3048), u('yd', 'yd', 'Yards', 'יארדים', 0.9144), u('mi', 'mi', 'Miles', 'מיילים', 1609.344)],
  area: [u('cm2', 'cm²', 'Square centimetres', 'סמ״ר', 1e-4), u('m2', 'm²', 'Square metres', 'מ״ר', 1), u('dunam', 'dunam', 'Dunams', 'דונם', 1000), u('ha', 'ha', 'Hectares', 'הקטרים', 1e4), u('km2', 'km²', 'Square kilometres', 'קמ״ר', 1e6), u('ft2', 'ft²', 'Square feet', 'רגל מרובעת', 0.09290304), u('acre', 'acre', 'Acres', 'אקרים', 4046.8564224)],
  volume: [u('ml', 'mL', 'Millilitres', 'מיליליטרים', 1e-6), u('cm3', 'cm³', 'Cubic centimetres', 'סמ״ק', 1e-6), u('l', 'L', 'Litres', 'ליטרים', 0.001), u('m3', 'm³', 'Cubic metres', 'מ״ק', 1), u('in3', 'in³', 'Cubic inches', 'אינץ׳ מעוקב', 1.6387064e-5), u('gal', 'gal', 'US gallons', 'גלונים (ארה״ב)', 0.003785411784)],
  speed: [u('ms', 'm/s', 'Metres per second', 'מטר לשנייה', 1), u('kmh', 'km/h', 'Kilometres per hour', 'קמ״ש', 1 / 3.6), u('mph', 'mph', 'Miles per hour', 'מייל לשעה', 0.44704), u('kn', 'kn', 'Knots', 'קשרים', 1852 / 3600)],
  time: [u('ms', 'ms', 'Milliseconds', 'אלפיות שנייה', 0.001), u('s', 's', 'Seconds', 'שניות', 1), u('min', 'min', 'Minutes', 'דקות', 60), u('h', 'h', 'Hours', 'שעות', 3600), u('d', 'd', 'Days', 'ימים', 86400), u('wk', 'wk', 'Weeks', 'שבועות', 604800), u('yr', 'yr', 'Years (365.25 d)', 'שנים (365.25 ימים)', 31557600)],
  mass: [u('mg', 'mg', 'Milligrams', 'מיליגרמים', 1e-6), u('g', 'g', 'Grams', 'גרמים', 0.001), u('kg', 'kg', 'Kilograms', 'קילוגרמים', 1), u('t', 't', 'Tonnes', 'טונות', 1000), u('oz', 'oz', 'Ounces', 'אונקיות', 0.028349523125), u('lb', 'lb', 'Pounds', 'ליברות', 0.45359237)],
  temperature: [u('c', '°C', 'Celsius', 'צלזיוס', 1, 273.15), u('f', '°F', 'Fahrenheit', 'פרנהייט', 5 / 9, 459.67 * (5 / 9)), u('k', 'K', 'Kelvin', 'קלווין', 1)],
}

export function convert(x: number, from: Unit, to: Unit): number {
  if (from.id === to.id) return x
  const [a, b] = [x * from.factor + (from.offset ?? 0), to.offset ?? 0]
  const size = Math.max(from.offset ?? 0, b)
  // Two offsets that cancel leave rounding dust: 32 °F is 0 °C, not 5.7E-14.
  return (Math.abs(a - b) < 1e-14 * size ? 0 : a - b) / to.factor
}
