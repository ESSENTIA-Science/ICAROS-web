/** The site setting that holds the public "Thanks to" list. */
export const THANKS_SETTING_ID = 'donate.thanks'

/** One name per line, the same rule as the public site's `toList`. */
export function thanksNames(value: string): string[] {
  return value.split('\n').map(line => line.trim()).filter(Boolean)
}
