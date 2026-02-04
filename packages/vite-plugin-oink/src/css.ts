import postcss from "postcss";
import nested from "postcss-nested";
import selectorParser from "postcss-selector-parser";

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
  return css.replace(/(\n|^)\s*(:[:a-zA-Z-]+)\s*\{/g, "$1&$2 {");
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

export interface OinkzClassInfo {
  originalName: string;
  generatedName: string;
}

export interface OinkzResult {
  classes: OinkzClassInfo[];
  css: string;
}

/**
 * Parse oinkz() stylesheet and extract class information.
 * Similar to CSS modules:
 * - Only top-level class selectors are exported
 * - All class references throughout the CSS are replaced with generated names
 * - Global styles (at-rules like @keyframes, @font-face, and non-class selectors
 *   like :root, html, body) are passed through unchanged
 *
 * Input:
 *   .container { max-width: 800px; }
 *   .title { font-size: 2rem; }
 *   :root { --primary: blue; }
 *   @keyframes fadeIn { from { opacity: 0; } to { opacity: 1; } }
 *
 * Output:
 *   - classes: [{ originalName: 'container', generatedName: 'o_abc' }, { originalName: 'title', generatedName: 'o_def' }]
 *   - css: .o_abc { max-width: 800px; } .o_def { font-size: 2rem; } :root { --primary: blue; } @keyframes fadeIn { ... }
 */
export function parseOinkzStyles(
  styles: string,
  generateClassName: (originalName: string) => string,
): OinkzResult {
  const classMap = new Map<string, string>();
  const exportedClasses: OinkzClassInfo[] = [];

  // Parse with postcss
  const root = postcss.parse(styles);

  // First pass: collect all top-level class names and generate mappings
  root.walkRules((rule) => {
    // Only process top-level rules for export
    if (rule.parent?.type !== "root") return;

    // Extract class name from simple class selector (e.g., ".container")
    const match = rule.selector.match(/^\.([a-zA-Z_][a-zA-Z0-9_-]*)$/);
    if (match) {
      const originalName = match[1];
      if (!classMap.has(originalName)) {
        const generatedName = generateClassName(originalName);
        classMap.set(originalName, generatedName);
        exportedClasses.push({ originalName, generatedName });
      }
    }
  });

  // Second pass: replace class references in selectors that contain classes
  root.walkRules((rule) => {
    // Skip selectors that don't contain any class references we know about
    // This preserves global selectors like :root, html, body, *, etc.
    const hasKnownClass = Array.from(classMap.keys()).some((className) =>
      rule.selector.includes(`.${className}`),
    );

    if (hasKnownClass) {
      rule.selector = replaceClassReferences(rule.selector, classMap);
    }

    // Handle pseudo-selectors that need & prefix (for nested rules)
    if (rule.selector.match(/^:[:a-zA-Z-]/) && rule.parent?.type !== "root") {
      rule.selector = `&${rule.selector}`;
    }
  });

  // Process with postcss-nested to expand nesting
  // At-rules like @keyframes, @font-face are automatically preserved
  const result = postcss([nested]).process(root, { from: undefined });

  return {
    classes: exportedClasses,
    css: result.css,
  };
}

/**
 * Replace class references in a selector with their generated names
 * Uses postcss-selector-parser for robust parsing (same as CSS modules)
 * e.g., ".container .title" -> ".o_abc123 .o_def456"
 */
function replaceClassReferences(
  selector: string,
  classMap: Map<string, string>,
): string {
  const processor = selectorParser((selectors) => {
    selectors.walkClasses((classNode) => {
      const generated = classMap.get(classNode.value);
      if (generated) {
        classNode.value = generated;
      }
    });
  });

  return processor.processSync(selector);
}

/**
 * Extract class names from oinkz() stylesheet without full transformation
 * Used for quick extraction during AST traversal
 */
export function extractOinkzClassNames(styles: string): string[] {
  const classNames: string[] = [];

  try {
    const root = postcss.parse(styles);

    root.walkRules((rule) => {
      if (rule.parent?.type !== "root") return;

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
