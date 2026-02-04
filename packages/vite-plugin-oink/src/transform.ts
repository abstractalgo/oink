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

interface OinkBinding {
  type: "oink";
  variableName: string;
  className: string;
  declaratorStart: number;
  declaratorEnd: number;
  declarationNode: any;
}

interface OinkzBindingForInline {
  type: "oinkz";
  variableName: string;
  classMap: Map<string, string>; // originalName -> generatedName
  declaratorStart: number;
  declaratorEnd: number;
  declarationNode: any;
}

type Binding = OinkBinding | OinkzBindingForInline;

interface Reference {
  binding: Binding;
  node: any;
  // For oinkz, the property being accessed
  property?: string;
}

/**
 * Check if a reference can be safely inlined
 */
function canInlineReference(ref: Reference, parent: any): boolean {
  if (ref.binding.type === "oink") {
    // For oink, we can inline simple identifier usages
    // Safe: className={btn}, `${btn}`, btn + "x"
    // Unsafe: doSomething(btn), { btn }, [btn]
    if (!parent) return false;

    // Safe contexts for identifier
    const safeParentTypes = [
      "JSXExpressionContainer", // className={btn}
      "TemplateLiteral", // `${btn}`
      "BinaryExpression", // btn + "x"
      "ConditionalExpression", // cond ? btn : other
      "LogicalExpression", // btn || other
      "MemberExpression", // Shouldn't happen for oink but handle it
    ];

    return safeParentTypes.includes(parent.type);
  } else {
    // For oinkz, we can only inline property access: styles.container
    // The reference should already be a MemberExpression
    return ref.property !== undefined;
  }
}

/**
 * Transform the source code by replacing oink`` and oinkz`` tagged templates
 * Also performs constant propagation to inline values where safe
 */
export function transformCode(
  code: string,
  filePath: string,
  isDev: boolean,
  shouldInline: boolean = false,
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

    // Track bindings for constant propagation
    const bindings: Binding[] = [];
    const references: Reference[] = [];
    const parentMap = new Map<any, any>();

    // Build parent map for context checking
    function buildParentMap(node: any, parent: any = null) {
      if (!node || typeof node !== "object") return;
      parentMap.set(node, parent);

      for (const key in node) {
        const child = node[key];
        if (Array.isArray(child)) {
          for (const item of child) {
            buildParentMap(item, node);
          }
        } else if (child && typeof child === "object" && child.type) {
          buildParentMap(child, node);
        }
      }
    }

    buildParentMap(ast);

    // First pass: find all oink/oinkz variable declarations
    walk(ast, (node) => {
      if (node.type !== "VariableDeclarator") return;
      if (!node.init || node.init.type !== "TaggedTemplateExpression") return;
      if (!node.id || node.id.type !== "Identifier") return;

      const tagged = node.init;
      const tag = tagged.tag;
      if (!tag || tag.type !== "Identifier") return;
      if (tag.name !== "oink" && tag.name !== "oinkz") return;

      const css = extractCssFromTemplateLiteral(tagged.quasi);
      if (css === null) {
        console.warn(
          `[vite-plugin-oink] Template expressions not supported in ${tag.name}\`\` in ${filePath}`,
        );
        return;
      }

      const variableName = node.id.name;

      if (tag.name === "oink") {
        const className = generateClassName(filePath, css, oinkIndex, isDev);
        const generatedCSS = transformCSS(css, className);

        oinkCalls.push({ className, css, generatedCSS });

        bindings.push({
          type: "oink",
          variableName,
          className,
          declaratorStart: node.start,
          declaratorEnd: node.end,
          declarationNode: parentMap.get(node), // VariableDeclaration
        });

        oinkIndex++;
        hasTransforms = true;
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

        oinkzCalls.push({ classes: result.classes, generatedCSS: result.css });

        const classMap = new Map<string, string>();
        for (const c of result.classes) {
          classMap.set(c.originalName, c.generatedName);
        }

        bindings.push({
          type: "oinkz",
          variableName,
          classMap,
          declaratorStart: node.start,
          declaratorEnd: node.end,
          declarationNode: parentMap.get(node),
        });

        oinkzIndex++;
        hasTransforms = true;
      }
    });

    if (!hasTransforms) {
      return null;
    }

    // Second pass: find all references to bound variables
    walk(ast, (node) => {
      if (node.type === "Identifier") {
        const binding = bindings.find((b) => b.variableName === node.name);
        if (!binding) return;

        // Skip the declaration itself
        const parent = parentMap.get(node);
        if (parent?.type === "VariableDeclarator" && parent.id === node) return;

        if (binding.type === "oink") {
          references.push({ binding, node });
        }
        // For oinkz, we only track MemberExpression accesses
      } else if (node.type === "MemberExpression" && !node.computed) {
        const obj = node.object;
        if (obj?.type !== "Identifier") return;

        const binding = bindings.find(
          (b) => b.type === "oinkz" && b.variableName === obj.name,
        );
        if (!binding) return;

        const prop = node.property;
        if (prop?.type !== "Identifier") return;

        references.push({
          binding,
          node,
          property: prop.name,
        });
      }
    });

    // Check which bindings can be fully inlined
    const canInline = new Map<Binding, boolean>();

    for (const binding of bindings) {
      // Skip inlining if disabled
      if (!shouldInline) {
        canInline.set(binding, false);
        continue;
      }

      const bindingRefs = references.filter((r) => r.binding === binding);

      if (bindingRefs.length === 0) {
        // No references - can remove declaration entirely
        canInline.set(binding, true);
        continue;
      }

      // Check if ALL references are safe to inline
      const allSafe = bindingRefs.every((ref) => {
        const parent = parentMap.get(ref.node);
        return canInlineReference(ref, parent);
      });

      canInline.set(binding, allSafe);
    }

    // Apply transformations
    for (const binding of bindings) {
      const shouldInline = canInline.get(binding);
      const bindingRefs = references.filter((r) => r.binding === binding);

      if (shouldInline) {
        // Inline all references
        for (const ref of bindingRefs) {
          if (binding.type === "oink") {
            s.overwrite(
              ref.node.start,
              ref.node.end,
              JSON.stringify(binding.className),
            );
          } else {
            // oinkz property access
            const generatedName = binding.classMap.get(ref.property!);
            if (generatedName) {
              s.overwrite(
                ref.node.start,
                ref.node.end,
                JSON.stringify(generatedName),
              );
            }
          }
        }

        // Remove the declaration
        const declNode = binding.declarationNode;
        if (declNode?.type === "VariableDeclaration") {
          if (declNode.declarations.length === 1) {
            // Only declarator, remove entire declaration including newline
            let end = declNode.end;
            // Try to remove trailing newline
            if (code[end] === "\n") end++;
            s.remove(declNode.start, end);
          } else {
            // Multiple declarators, only remove this one
            // Find the comma and remove it too
            const idx = declNode.declarations.indexOf(
              declNode.declarations.find(
                (d: any) => d.start === binding.declaratorStart,
              ),
            );
            if (idx === 0) {
              // First declarator, remove up to next
              const next = declNode.declarations[1];
              s.remove(binding.declaratorStart, next.start);
            } else {
              // Not first, remove from previous comma
              const prev = declNode.declarations[idx - 1];
              s.remove(prev.end, binding.declaratorEnd);
            }
          }
        }
      } else {
        // Can't inline - just replace the tagged template with the value
        if (binding.type === "oink") {
          const declNode = ast.body
            .flatMap((n: any) =>
              n.type === "VariableDeclaration" ? n.declarations : [],
            )
            .find(
              (d: any) =>
                d.id?.name === binding.variableName &&
                d.init?.type === "TaggedTemplateExpression",
            );
          if (declNode?.init) {
            s.overwrite(
              declNode.init.start,
              declNode.init.end,
              JSON.stringify(binding.className),
            );
          }
        } else {
          const declNode = ast.body
            .flatMap((n: any) =>
              n.type === "VariableDeclaration" ? n.declarations : [],
            )
            .find(
              (d: any) =>
                d.id?.name === binding.variableName &&
                d.init?.type === "TaggedTemplateExpression",
            );
          if (declNode?.init) {
            s.overwrite(
              declNode.init.start,
              declNode.init.end,
              generateObjectLiteral(
                Array.from(binding.classMap.entries()).map(([orig, gen]) => ({
                  originalName: orig,
                  generatedName: gen,
                })),
              ),
            );
          }
        }
      }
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