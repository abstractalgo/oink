import { generateClassName } from './utils.js';
import { transformCSS } from './css.js';

export interface OinkCall {
  className: string;
  css: string;
  generatedCSS: string;
  start: number;
  end: number;
}

/**
 * Find all oink() calls in the source code and extract their CSS content
 */
export function findOinkCalls(
  code: string,
  filePath: string,
  isDev: boolean
): OinkCall[] {
  const calls: OinkCall[] = [];

  // Match oink(`...`) or oink('...') or oink("...")
  // This regex handles template literals and regular strings
  const oinkPattern = /\boink\s*\(\s*(`[\s\S]*?`|'[^']*'|"[^"]*")\s*\)/g;

  let match;
  let index = 0;

  while ((match = oinkPattern.exec(code)) !== null) {
    const fullMatch = match[0];
    const stringLiteral = match[1];

    // Extract the CSS content from the string literal
    let css: string;
    if (stringLiteral.startsWith('`')) {
      // Template literal - remove backticks
      css = stringLiteral.slice(1, -1);
    } else {
      // Regular string - remove quotes
      css = stringLiteral.slice(1, -1);
    }

    const className = generateClassName(filePath, css, index, isDev);
    const generatedCSS = transformCSS(css, className);

    calls.push({
      className,
      css,
      generatedCSS,
      start: match.index,
      end: match.index + fullMatch.length,
    });

    index++;
  }

  return calls;
}

/**
 * Transform the source code by replacing oink() calls with class name strings
 */
export function transformCode(
  code: string,
  filePath: string,
  isDev: boolean
): { code: string; calls: OinkCall[] } | null {
  const calls = findOinkCalls(code, filePath, isDev);

  if (calls.length === 0) {
    return null;
  }

  // Replace oink() calls with class name strings (in reverse order to preserve positions)
  let transformedCode = code;
  for (let i = calls.length - 1; i >= 0; i--) {
    const call = calls[i];
    transformedCode =
      transformedCode.slice(0, call.start) +
      JSON.stringify(call.className) +
      transformedCode.slice(call.end);
  }

  return { code: transformedCode, calls };
}
