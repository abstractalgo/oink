import type { Plugin, ResolvedConfig } from 'vite';
import { shouldTransformFile } from './utils.js';
import { transformCode, type OinkCall } from './transform.js';

const VIRTUAL_CSS_ID = 'virtual:oink-styles.css';
const RESOLVED_VIRTUAL_CSS_ID = '\0virtual:oink-styles.css';

export interface OinkPluginOptions {
  // Future options can go here
}

export function oinkPlugin(_options: OinkPluginOptions = {}): Plugin {
  let config: ResolvedConfig;
  const collectedCSS = new Map<string, OinkCall[]>();
  let cssInjected = false;

  return {
    name: 'vite-plugin-oink',
    enforce: 'pre',

    configResolved(resolvedConfig) {
      config = resolvedConfig;
    },

    buildStart() {
      // Reset state for each build
      collectedCSS.clear();
      cssInjected = false;
    },

    resolveId(id) {
      if (id === VIRTUAL_CSS_ID) {
        return RESOLVED_VIRTUAL_CSS_ID;
      }
      return null;
    },

    load(id) {
      if (id === RESOLVED_VIRTUAL_CSS_ID) {
        // Return all collected CSS
        return getAllCollectedCSS();
      }
      return null;
    },

    transform(code, id) {
      // Transform JS/TS/JSX/TSX files
      if (shouldTransformFile(id)) {
        const isDev = config.command === 'serve';
        const result = transformCode(code, id, isDev);

        if (result) {
          // Store the collected CSS for this file
          collectedCSS.set(id, result.calls);

          // Add import for virtual CSS module if this file uses oink
          let transformedCode = result.code;

          // Check if file imports from 'oink' and add virtual CSS import
          if (code.includes("from 'oink'") || code.includes('from "oink"')) {
            if (!cssInjected) {
              // Add the virtual CSS import at the top
              transformedCode = `import '${VIRTUAL_CSS_ID}';\n${transformedCode}`;
              cssInjected = true;
            }
          }

          return {
            code: transformedCode,
            map: null,
          };
        }
      }

      return null;
    },

    // Handle HMR
    handleHotUpdate({ file, server, modules }) {
      if (shouldTransformFile(file)) {
        // Invalidate the virtual CSS module so it gets regenerated
        const virtualMod = server.moduleGraph.getModuleById(RESOLVED_VIRTUAL_CSS_ID);
        if (virtualMod) {
          server.moduleGraph.invalidateModule(virtualMod);
          return [...modules, virtualMod];
        }
      }
      return;
    },
  };

  function getAllCollectedCSS(): string {
    const cssBlocks: string[] = [];

    for (const [_filePath, calls] of collectedCSS) {
      for (const call of calls) {
        cssBlocks.push(call.generatedCSS);
      }
    }

    return cssBlocks.join('\n\n');
  }
}

export default oinkPlugin;
