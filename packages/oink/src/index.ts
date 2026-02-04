/**
 * Creates a unique CSS class name from the provided styles.
 *
 * At build time, this function call is replaced with the generated class name string.
 * The CSS is extracted and collected into the stylesheet.
 *
 * @param css - CSS styles to apply to the generated class
 * @returns A unique class name string
 *
 * @example
 * ```tsx
 * const className = oink(`
 *   color: black;
 *   :hover {
 *     color: blue;
 *   }
 * `);
 * ```
 */
export function oink(css: string): string {
  // Runtime fallback for dev mode before the plugin transforms the code
  // In production, this entire call is replaced with the class name string
  const hash = simpleHash(css);
  return `oink_${hash}`;
}

function simpleHash(str: string): string {
  let hash = 0;
  for (let i = 0; i < str.length; i++) {
    const char = str.charCodeAt(i);
    hash = ((hash << 5) - hash) + char;
    hash = hash & hash; // Convert to 32bit integer
  }
  return Math.abs(hash).toString(36).slice(0, 8);
}
