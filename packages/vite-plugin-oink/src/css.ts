import postcss from 'postcss';
import nested from 'postcss-nested';

/**
 * Preprocess CSS to convert bare pseudo-selectors to parent-attached form.
 *
 * Converts:
 *   :hover { ... }
 *   ::before { ... }
 *
 * To:
 *   &:hover { ... }
 *   &::before { ... }
 *
 * This allows postcss-nested to properly attach them to the parent selector.
 */
function preprocessPseudoSelectors(css: string): string {
  // Match lines that start with : or :: (pseudo-selectors) at the rule level
  // and prefix them with &
  return css.replace(/(\n|^)\s*(:[:a-zA-Z-]+)\s*\{/g, '$1&$2 {');
}

/**
 * Transform CSS from oink() call into proper CSS with generated class name
 *
 * Uses postcss for proper CSS parsing and transformation.
 *
 * Input:
 *   color: black;
 *   :hover { color: blue; }
 *
 * Output:
 *   .ClassName { color: black; }
 *   .ClassName:hover { color: blue; }
 */
export function transformCSS(css: string, className: string): string {
  // Preprocess to handle bare pseudo-selectors
  const preprocessed = preprocessPseudoSelectors(css);

  // Wrap the CSS in a rule with the generated class name
  // This allows postcss-nested to properly expand nested selectors
  const wrappedCSS = `.${className} { ${preprocessed} }`;

  // Process with postcss and postcss-nested to expand nesting
  const result = postcss([nested]).process(wrappedCSS, { from: undefined });

  return result.css;
}

export interface Oink2ClassInfo {
  originalName: string;
  generatedName: string;
  css: string;
}

/**
 * Parse oink2() stylesheet and extract class information
 *
 * Input:
 *   .container { max-width: 800px; }
 *   .title { font-size: 2rem; :hover { color: blue; } }
 *
 * Returns class info for each selector with generated names and CSS
 */
export function parseOink2Styles(
  styles: string,
  generateClassName: (originalName: string) => string
): Oink2ClassInfo[] {
  const classes: Oink2ClassInfo[] = [];

  // Parse with postcss to properly handle nested structures
  const root = postcss.parse(styles);

  root.walkRules((rule) => {
    // Only process top-level class selectors
    if (rule.parent?.type !== 'root') return;

    // Extract class name from selector (e.g., ".container" -> "container")
    const match = rule.selector.match(/^\.([a-zA-Z_][a-zA-Z0-9_-]*)$/);
    if (!match) return;

    const originalName = match[1];
    const generatedName = generateClassName(originalName);

    // Clone the rule and change the selector to the generated name
    const clonedRule = rule.clone();
    clonedRule.selector = `.${generatedName}`;

    // Preprocess pseudo-selectors within the rule
    clonedRule.walkRules((nestedRule) => {
      if (nestedRule.selector.match(/^:[:a-zA-Z-]/)) {
        nestedRule.selector = `&${nestedRule.selector}`;
      }
    });

    // Process with postcss-nested to expand nesting
    const tempRoot = postcss.root().append(clonedRule);
    const result = postcss([nested]).process(tempRoot, { from: undefined });

    classes.push({
      originalName,
      generatedName,
      css: result.css,
    });
  });

  return classes;
}

/**
 * Extract class names from oink2() stylesheet without full transformation
 * Used for quick extraction during AST traversal
 */
export function extractOink2ClassNames(styles: string): string[] {
  const classNames: string[] = [];

  try {
    const root = postcss.parse(styles);

    root.walkRules((rule) => {
      if (rule.parent?.type !== 'root') return;

      const match = rule.selector.match(/^\.([a-zA-Z_][a-zA-Z0-9_-]*)$/);
      if (match) {
        classNames.push(match[1]);
      }
    });
  } catch {
    // Fallback to regex for invalid CSS
    const classRegex = /\.([a-zA-Z_][a-zA-Z0-9_-]*)\s*\{/g;
    let match;
    while ((match = classRegex.exec(styles)) !== null) {
      classNames.push(match[1]);
    }
  }

  return classNames;
}
