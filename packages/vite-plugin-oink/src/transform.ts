import { parseSync } from "oxc-parser";
import MagicString from "magic-string";
import { generateClassName } from "./utils.js";
import { transformCSS, parseOinkzStyles, extractOinkzClassNames, type OinkzClassInfo } from "./css.js";

export interface OinkCall {
  className: string;
  css: string;
  generatedCSS: string;
}

export interface OinkzValidationError {
  property: string;
  variableName: string;
  availableClasses: string[];
  line: number;
  column: number;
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
  return code.includes("oink\`") || code.includes("oinkz\`");
}

/**
 * Extract CSS string from a TemplateLiteral AST node
 */
function extractCssFromTemplateLiteral(node: any): string | null {
  if (node.type !== "TemplateLiteral") {
    return null;
  }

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
 * Find all oink`` and oinkz`` tagged templates in the source code using AST parsing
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
      if (node.type !== "TaggedTemplateExpression") return;

      const tag = node.tag;
      if (!tag || tag.type !== "Identifier") return;

      // Only process oink`` and oinkz`` tagged templates
      if (tag.name !== "oink" && tag.name !== "oinkz") return;

      const css = extractCssFromTemplateLiteral(node.quasi);
      if (css === null) {
        console.warn(
          `[vite-plugin-oink] Template expressions not supported in ${tag.name}\`\` in ${filePath}`,
        );
        return;
      }

      if (tag.name === "oink") {
        const className = generateClassName(filePath, css, oinkIndex, isDev);
        const generatedCSS = transformCSS(css, className);

        oinkCalls.push({
          className,
          css,
          generatedCSS,
        });

        oinkIndex++;
      } else if (tag.name === "oinkz") {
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
 * Transform the source code by replacing oink`` and oinkz`` tagged templates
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
      if (node.type !== "TaggedTemplateExpression") return;

      const tag = node.tag;
      if (!tag || tag.type !== "Identifier") return;

      // Only process oink`` and oinkz`` tagged templates
      if (tag.name !== "oink" && tag.name !== "oinkz") return;

      const css = extractCssFromTemplateLiteral(node.quasi);
      if (css === null) {
        console.warn(
          `[vite-plugin-oink] Template expressions not supported in ${tag.name}\`\` in ${filePath}`,
        );
        return;
      }

      if (tag.name === "oink") {
        const className = generateClassName(filePath, css, oinkIndex, isDev);
        const generatedCSS = transformCSS(css, className);

        oinkCalls.push({
          className,
          css,
          generatedCSS,
        });

        // Replace the oink`` tagged template with the class name string
        if (node.start !== undefined && node.end !== undefined) {
          s.overwrite(node.start, node.end, JSON.stringify(className));
          hasTransforms = true;
        }

        oinkIndex++;
      } else if (tag.name === "oinkz") {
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

        // Replace the oinkz`` tagged template with an object literal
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

interface OinkzBinding {
  variableName: string;
  classNames: string[];
}

/**
 * Get line and column from position in code
 */
function getLineAndColumn(
  code: string,
  position: number,
): { line: number; column: number } {
  const lines = code.slice(0, position).split("\n");
  return {
    line: lines.length,
    column: lines[lines.length - 1].length + 1,
  };
}

/**
 * Validate oinkz property accesses and return errors for invalid accesses
 */
export function validateOinkzAccesses(
  code: string,
  filePath: string,
): OinkzValidationError[] {
  if (!mightContainOink(code)) {
    return [];
  }

  const errors: OinkzValidationError[] = [];
  const bindings: OinkzBinding[] = [];

  try {
    const result = parseSync(filePath, code);
    const ast = result.program;

    // First pass: collect all oinkz variable bindings
    walk(ast, (node) => {
      if (
        node.type === "VariableDeclarator" &&
        node.init?.type === "TaggedTemplateExpression"
      ) {
        const tagged = node.init;
        const tag = tagged.tag;

        if (tag?.type === "Identifier" && tag.name === "oinkz") {
          const css = extractCssFromTemplateLiteral(tagged.quasi);
          if (css !== null && node.id?.type === "Identifier") {
            const classNames = extractOinkzClassNames(css);
            bindings.push({
              variableName: node.id.name,
              classNames,
            });
          }
        }
      }
    });

    if (bindings.length === 0) {
      return [];
    }

    // Second pass: find property accesses on oinkz variables
    walk(ast, (node) => {
      if (node.type === "MemberExpression" && !node.computed) {
        const obj = node.object;
        const prop = node.property;

        if (obj?.type === "Identifier" && prop?.type === "Identifier") {
          const binding = bindings.find((b) => b.variableName === obj.name);
          if (binding && !binding.classNames.includes(prop.name)) {
            const { line, column } = getLineAndColumn(code, prop.start);
            errors.push({
              property: prop.name,
              variableName: obj.name,
              availableClasses: binding.classNames,
              line,
              column,
            });
          }
        }
      }
    });
  } catch (e) {
    // Parse error - skip validation
  }

  return errors;
}