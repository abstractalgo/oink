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
