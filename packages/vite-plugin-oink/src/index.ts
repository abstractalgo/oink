import type { Plugin, ResolvedConfig } from "vite";
import { shouldTransformFile, isCSSFile } from "./utils.js";
import {
  transformCode,
  findAllOinkCalls,
  validateOinkzAccesses,
  type OinkCall,
  type OinkzCall,
} from "./transform.js";
import { readFileSync } from "fs";

const OINK_MARKER = "@oink;";
const VIRTUAL_CSS_SUFFIX = ".oink.css";

export interface OinkPluginOptions {
  /**
   * Inline class names at usage sites and remove intermediate variables.
   * - `true`: Always inline
   * - `false`: Never inline
   * - `'production'`: Only inline in production builds (default)
   */
  inline?: boolean | "production";
}

interface CollectedCSS {
  oinkCalls: OinkCall[];
  oinkzCalls: OinkzCall[];
}

export function oinkPlugin(options: OinkPluginOptions = {}): Plugin {
  const { inline = "production" } = options;
  let config: ResolvedConfig;
  const collectedCSS = new Map<string, CollectedCSS>();

  return {
    name: "vite-plugin-oink",
    enforce: "pre",

    configResolved(resolvedConfig) {
      config = resolvedConfig;
    },

    buildStart() {
      collectedCSS.clear();
    },

    resolveId(id) {
      // Handle virtual CSS modules (e.g., /path/to/App.tsx.oink.css)
      if (id.endsWith(VIRTUAL_CSS_SUFFIX)) {
        return "\0" + id;
      }
      return null;
    },

    load(id) {
      // Load virtual CSS module content
      if (id.startsWith("\0") && id.endsWith(VIRTUAL_CSS_SUFFIX)) {
        const originalFile = id.slice(1, -VIRTUAL_CSS_SUFFIX.length);
        const collected = collectedCSS.get(originalFile);
        if (collected) {
          const cssBlocks: string[] = [];
          for (const call of collected.oinkCalls) {
            cssBlocks.push(call.generatedCSS);
          }
          for (const call of collected.oinkzCalls) {
            cssBlocks.push(call.generatedCSS);
          }
          return cssBlocks.join("\n\n");
        }
        return "";
      }
      return null;
    },

    transform(code, id) {
      // Transform JS/TS/JSX/TSX files
      if (shouldTransformFile(id)) {
        const isDev = config.command === "serve";

        // Validate oinkz property accesses
        const validationErrors = validateOinkzAccesses(code, id);
        if (validationErrors.length > 0) {
          const errorMessages = validationErrors.map((err) => {
            const available =
              err.availableClasses.length > 0
                ? `Available: ${err.availableClasses.join(", ")}`
                : "No classes defined";
            return `${id}:${err.line}:${err.column} - Property '${err.property}' does not exist on '${err.variableName}'. ${available}`;
          });

          // In build mode, throw error to fail the build
          if (!isDev) {
            this.error(
              `[oink] Invalid oinkz property access:\n${errorMessages.join("\n")}`,
            );
          } else {
            // In dev mode, warn but don't break
            for (const msg of errorMessages) {
              this.warn(`[oink] ${msg}`);
            }
          }
        }

        const shouldInline =
          inline === true || (inline === "production" && !isDev);
        const result = transformCode(code, id, isDev, shouldInline);

        if (
          result &&
          (result.oinkCalls.length > 0 || result.oinkzCalls.length > 0)
        ) {
          // Store CSS for this file
          collectedCSS.set(id, {
            oinkCalls: result.oinkCalls,
            oinkzCalls: result.oinkzCalls,
          });

          let transformedCode = result.code;

          if (isDev) {
            // In dev mode, add import for virtual CSS module - Vite handles CSS injection/HMR
            const virtualCSSId = `${id}${VIRTUAL_CSS_SUFFIX}`;
            transformedCode = `import ${JSON.stringify(virtualCSSId)};\n${transformedCode}`;
          }
          // In production, CSS is injected at the @oink marker via generateBundle

          return {
            code: transformedCode,
            map: null,
          };
        }

        if (result) {
          return {
            code: result.code,
            map: null,
          };
        }
      }

      // Transform CSS files with the marker (production only)
      if (isCSSFile(id) && code.includes(OINK_MARKER)) {
        if (config.command === "serve") {
          // In dev mode, remove the marker - styles come from virtual modules
          return {
            code: code.replace(OINK_MARKER, ""),
            map: null,
          };
        }
        // In production, keep the marker - we'll replace it in generateBundle
      }

      return null;
    },

    // Handle HMR - update CSS before Vite processes the module
    async handleHotUpdate({ file, server, modules }) {
      if (!shouldTransformFile(file)) return;

      // Re-read and re-process the file to get updated CSS
      try {
        const code = readFileSync(file, "utf-8");
        const isDev = true;
        const { oinkCalls, oinkzCalls } = findAllOinkCalls(code, file, isDev);

        if (oinkCalls.length > 0 || oinkzCalls.length > 0) {
          // Update collected CSS with new content
          collectedCSS.set(file, { oinkCalls, oinkzCalls });

          // Invalidate the virtual CSS module
          const virtualId = "\0" + file + VIRTUAL_CSS_SUFFIX;
          const cssMod = server.moduleGraph.getModuleById(virtualId);

          if (cssMod) {
            server.moduleGraph.invalidateModule(cssMod);
            // Return both the original modules and the CSS module for HMR
            return [...modules, cssMod];
          }
        }
      } catch (e) {
        // File read failed, let normal HMR handle it
      }

      return modules;
    },

    // For production builds, inject collected CSS at the marker
    generateBundle(_options, bundle) {
      if (config.command !== "build") return;

      const allCSS = getAllCollectedCSS();
      if (!allCSS) return;

      // Find CSS assets and replace the @oink marker
      for (const [_fileName, chunk] of Object.entries(bundle)) {
        if (chunk.type === "asset" && typeof chunk.source === "string") {
          if (chunk.source.includes("@oink")) {
            chunk.source = chunk.source.replace(/@oink;?/g, allCSS);
          }
        }
      }
    },
  };

  function getAllCollectedCSS(): string {
    const cssBlocks: string[] = [];
    for (const [_filePath, collected] of collectedCSS) {
      for (const call of collected.oinkCalls) {
        cssBlocks.push(call.generatedCSS);
      }
      for (const call of collected.oinkzCalls) {
        cssBlocks.push(call.generatedCSS);
      }
    }
    return cssBlocks.join("\n\n");
  }
}

export default oinkPlugin;
