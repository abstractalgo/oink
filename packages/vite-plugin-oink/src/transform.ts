import { parseSync } from "oxc-parser";
import MagicString from "magic-string";
import { generateClassName } from "./utils.js";
import { transformCSS, parseOinkzStyles, type OinkzClassInfo } from "./css.js";

export interface OinkCall {
  className: string;
  css: string;
  generatedCSS: string;
}

export interface OinkzCall {
  classes: OinkzClassInfo[];
  generatedCSS: string;
}

export interface TransformResult {
  code: string;
  oinkCalls: OinkCall[];
  oinkzCalls: OinkzCall[];
}

/**
 * Quick check to avoid parsing files that don't use oink
 */
function mightContainOink(code: string): boolean {
  return code.includes("oink(") || code.includes("oinkz(");
}

/**
 * Extract CSS string from an AST node
 */
function extractCssFromNode(node: any): string | null {
  if (node.type === "StringLiteral") {
    return node.value;
  }

  if (node.type === "TemplateLiteral") {
    // Only support template literals without expressions
    if (node.expressions && node.expressions.length > 0) {
      return null;
    }
    // For oxc-parser, we need to extract from quasis
    if (node.quasis && node.quasis.length > 0) {
      return node.quasis
        .map((q: any) => q.value?.cooked ?? q.value?.raw ?? "")
        .join("");
    }
  }

  return null;
}

/**
 * Simple recursive AST walker
 */
function walk(node: any, callback: (node: any) => void) {
  if (!node || typeof node !== "object") return;

  callback(node);

  for (const key in node) {
    const child = node[key];
    if (Array.isArray(child)) {
      for (const item of child) {
        walk(item, callback);
      }
    } else if (child && typeof child === "object" && child.type) {
      walk(child, callback);
    }
  }
}

/**
 * Find all oink() and oinkz() calls in the source code using AST parsing
 */
export function findAllOinkCalls(
  code: string,
  filePath: string,
  isDev: boolean,
): { oinkCalls: OinkCall[]; oinkzCalls: OinkzCall[] } {
  // Quick bailout - skip parsing if file doesn't contain oink
  if (!mightContainOink(code)) {
    return { oinkCalls: [], oinkzCalls: [] };
  }

  const oinkCalls: OinkCall[] = [];
  const oinkzCalls: OinkzCall[] = [];

  try {
    const result = parseSync(filePath, code);
    const ast = result.program;

    let oinkIndex = 0;
    let oinkzIndex = 0;

    walk(ast, (node) => {
      if (node.type !== "CallExpression") return;

      const callee = node.callee;
      if (!callee || callee.type !== "Identifier") return;

      // Only process oink() and oinkz() calls
      if (callee.name !== "oink" && callee.name !== "oinkz") return;

      const args = node.arguments;
      if (!args || args.length === 0) return;

      const arg = args[0];
      if (!arg) return;

      const css = extractCssFromNode(arg);
      if (css === null) {
        console.warn(
          `[vite-plugin-oink] Unsupported argument type in ${callee.name}() call in ${filePath}`,
        );
        return;
      }

      if (callee.name === "oink") {
        const className = generateClassName(filePath, css, oinkIndex, isDev);
        const generatedCSS = transformCSS(css, className);

        oinkCalls.push({
          className,
          css,
          generatedCSS,
        });

        oinkIndex++;
      } else if (callee.name === "oinkz") {
        const result = parseOinkzStyles(css, (originalName) =>
          generateClassName(
            filePath,
            css + originalName,
            oinkzIndex,
            isDev,
            originalName,
          ),
        );

        oinkzCalls.push({
          classes: result.classes,
          generatedCSS: result.css,
        });

        oinkzIndex++;
      }
    });
  } catch (e) {
    console.error(`[vite-plugin-oink] Failed to parse ${filePath}:`, e);
  }

  return { oinkCalls, oinkzCalls };
}

// Keep backward compatibility
export function findOinkCalls(
  code: string,
  filePath: string,
  isDev: boolean,
): OinkCall[] {
  return findAllOinkCalls(code, filePath, isDev).oinkCalls;
}

/**
 * Transform the source code by replacing oink() and oinkz() calls
 */
export function transformCode(
  code: string,
  filePath: string,
  isDev: boolean,
): TransformResult | null {
  // Quick bailout - skip parsing if file doesn't contain oink
  if (!mightContainOink(code)) {
    return null;
  }

  const oinkCalls: OinkCall[] = [];
  const oinkzCalls: OinkzCall[] = [];

  try {
    const result = parseSync(filePath, code);
    const ast = result.program;

    const s = new MagicString(code);
    let oinkIndex = 0;
    let oinkzIndex = 0;
    let hasTransforms = false;

    walk(ast, (node) => {
      if (node.type !== "CallExpression") return;

      const callee = node.callee;
      if (!callee || callee.type !== "Identifier") return;

      // Only process oink() and oinkz() calls
      if (callee.name !== "oink" && callee.name !== "oinkz") return;

      const args = node.arguments;
      if (!args || args.length === 0) return;

      const arg = args[0];
      if (!arg) return;

      const css = extractCssFromNode(arg);
      if (css === null) {
        console.warn(
          `[vite-plugin-oink] Unsupported argument type in ${callee.name}() call in ${filePath}`,
        );
        return;
      }

      if (callee.name === "oink") {
        const className = generateClassName(filePath, css, oinkIndex, isDev);
        const generatedCSS = transformCSS(css, className);

        oinkCalls.push({
          className,
          css,
          generatedCSS,
        });

        // Replace the oink() call with the class name string
        if (node.start !== undefined && node.end !== undefined) {
          s.overwrite(node.start, node.end, JSON.stringify(className));
          hasTransforms = true;
        }

        oinkIndex++;
      } else if (callee.name === "oinkz") {
        const result = parseOinkzStyles(css, (originalName) =>
          generateClassName(
            filePath,
            css + originalName,
            oinkzIndex,
            isDev,
            originalName,
          ),
        );

        oinkzCalls.push({
          classes: result.classes,
          generatedCSS: result.css,
        });

        // Replace the oinkz() call with an object literal
        if (node.start !== undefined && node.end !== undefined) {
          const objectLiteral = generateObjectLiteral(result.classes);
          s.overwrite(node.start, node.end, objectLiteral);
          hasTransforms = true;
        }

        oinkzIndex++;
      }
    });

    if (!hasTransforms) {
      return null;
    }

    return { code: s.toString(), oinkCalls, oinkzCalls };
  } catch (e) {
    console.error(`[vite-plugin-oink] Failed to transform ${filePath}:`, e);
    return null;
  }
}

/**
 * Generate an object literal string from class info
 * e.g., { container: "o_abc123", title: "o_def456" }
 */
function generateObjectLiteral(classes: OinkzClassInfo[]): string {
  const entries = classes.map(
    (c) =>
      `${JSON.stringify(c.originalName)}: ${JSON.stringify(c.generatedName)}`,
  );
  return `{ ${entries.join(", ")} }`;
}
