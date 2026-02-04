import { parseSync } from 'oxc-parser';
import MagicString from 'magic-string';
import { generateClassName } from './utils.js';
import { transformCSS } from './css.js';

export interface OinkCall {
  className: string;
  css: string;
  generatedCSS: string;
}

/**
 * Quick check to avoid parsing files that don't use oink
 */
function mightContainOink(code: string): boolean {
  return code.includes('oink(');
}

/**
 * Extract CSS string from an AST node
 */
function extractCssFromNode(node: any): string | null {
  if (node.type === 'StringLiteral') {
    return node.value;
  }

  if (node.type === 'TemplateLiteral') {
    // Only support template literals without expressions
    if (node.expressions && node.expressions.length > 0) {
      return null;
    }
    // For oxc-parser, we need to extract from quasis
    if (node.quasis && node.quasis.length > 0) {
      return node.quasis.map((q: any) => q.value?.cooked ?? q.value?.raw ?? '').join('');
    }
  }

  return null;
}

/**
 * Simple recursive AST walker
 */
function walk(node: any, callback: (node: any) => void) {
  if (!node || typeof node !== 'object') return;

  callback(node);

  for (const key in node) {
    const child = node[key];
    if (Array.isArray(child)) {
      for (const item of child) {
        walk(item, callback);
      }
    } else if (child && typeof child === 'object' && child.type) {
      walk(child, callback);
    }
  }
}

/**
 * Find all oink() calls in the source code using AST parsing
 */
export function findOinkCalls(
  code: string,
  filePath: string,
  isDev: boolean
): OinkCall[] {
  // Quick bailout - skip parsing if file doesn't contain oink()
  if (!mightContainOink(code)) {
    return [];
  }

  const calls: OinkCall[] = [];

  try {
    const result = parseSync(filePath, code);
    const ast = result.program;

    let index = 0;

    walk(ast, (node) => {
      if (node.type !== 'CallExpression') return;

      // Check if this is a call to `oink`
      const callee = node.callee;
      if (!callee || callee.type !== 'Identifier' || callee.name !== 'oink') {
        return;
      }

      // Get the first argument
      const args = node.arguments;
      if (!args || args.length === 0) return;

      const arg = args[0];
      if (!arg) return;

      const css = extractCssFromNode(arg);
      if (css === null) {
        console.warn(
          `[vite-plugin-oink] Unsupported argument type in oink() call in ${filePath}`
        );
        return;
      }

      const className = generateClassName(filePath, css, index, isDev);
      const generatedCSS = transformCSS(css, className);

      calls.push({
        className,
        css,
        generatedCSS,
      });

      index++;
    });
  } catch (e) {
    console.error(`[vite-plugin-oink] Failed to parse ${filePath}:`, e);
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
  // Quick bailout - skip parsing if file doesn't contain oink()
  if (!mightContainOink(code)) {
    return null;
  }

  const calls: OinkCall[] = [];

  try {
    const result = parseSync(filePath, code);
    const ast = result.program;

    const s = new MagicString(code);
    let index = 0;
    let hasTransforms = false;

    walk(ast, (node) => {
      if (node.type !== 'CallExpression') return;

      // Check if this is a call to `oink`
      const callee = node.callee;
      if (!callee || callee.type !== 'Identifier' || callee.name !== 'oink') {
        return;
      }

      // Get the first argument
      const args = node.arguments;
      if (!args || args.length === 0) return;

      const arg = args[0];
      if (!arg) return;

      const css = extractCssFromNode(arg);
      if (css === null) {
        console.warn(
          `[vite-plugin-oink] Unsupported argument type in oink() call in ${filePath}`
        );
        return;
      }

      const className = generateClassName(filePath, css, index, isDev);
      const generatedCSS = transformCSS(css, className);

      calls.push({
        className,
        css,
        generatedCSS,
      });

      // Replace the oink() call with the class name string
      if (node.start !== undefined && node.end !== undefined) {
        s.overwrite(node.start, node.end, JSON.stringify(className));
        hasTransforms = true;
      }

      index++;
    });

    if (!hasTransforms) {
      return null;
    }

    return { code: s.toString(), calls };
  } catch (e) {
    console.error(`[vite-plugin-oink] Failed to transform ${filePath}:`, e);
    return null;
  }
}
