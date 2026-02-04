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

/**
 * Creates multiple CSS classes from a stylesheet-like syntax.
 * Returns an object mapping class names to generated unique class names.
 *
 * At build time, this function call is replaced with a literal object.
 * The CSS is extracted and collected into the stylesheet.
 *
 * @param styles - CSS styles with class selectors
 * @returns An object mapping original class names to generated class names
 *
 * @example
 * ```tsx
 * const styles = oink2(`
 *   .container {
 *     max-width: 800px;
 *   }
 *   .title {
 *     font-size: 2rem;
 *   }
 * `);
 *
 * // styles.container => "o_abc123"
 * // styles.title => "o_def456"
 * ```
 */
export function oink2<K extends string = string>(
  styles: string
): Record<K, string> {
  // Runtime fallback - parse class names and generate hashes
  // In production, this entire call is replaced with a literal object
  const classNames: Record<string, string> = {};
  const classRegex = /\.([a-zA-Z_][a-zA-Z0-9_-]*)\s*\{/g;
  let match;

  while ((match = classRegex.exec(styles)) !== null) {
    const className = match[1];
    const hash = simpleHash(styles + className);
    classNames[className] = `oink_${hash}`;
  }

  return classNames as Record<K, string>;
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
