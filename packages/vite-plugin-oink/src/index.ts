import type { Plugin, ResolvedConfig } from 'vite';
import { shouldTransformFile, isCSSFile } from './utils.js';
import { transformCode, findAllOinkCalls, type OinkCall, type Oink2Call } from './transform.js';
import { readFileSync } from 'fs';

const OINK_MARKER = '@oink;';
const VIRTUAL_CSS_SUFFIX = '.oink.css';

export interface OinkPluginOptions {
  // Future options can go here
}

interface CollectedCSS {
  oinkCalls: OinkCall[];
  oink2Calls: Oink2Call[];
}

export function oinkPlugin(_options: OinkPluginOptions = {}): Plugin {
  let config: ResolvedConfig;
  const collectedCSS = new Map<string, CollectedCSS>();

  return {
    name: 'vite-plugin-oink',
    enforce: 'pre',

    configResolved(resolvedConfig) {
      config = resolvedConfig;
    },

    buildStart() {
      collectedCSS.clear();
    },

    resolveId(id) {
      // Handle virtual CSS modules (e.g., /path/to/App.tsx.oink.css)
      if (id.endsWith(VIRTUAL_CSS_SUFFIX)) {
        return '\0' + id;
      }
      return null;
    },

    load(id) {
      // Load virtual CSS module content
      if (id.startsWith('\0') && id.endsWith(VIRTUAL_CSS_SUFFIX)) {
        const originalFile = id.slice(1, -VIRTUAL_CSS_SUFFIX.length);
        const collected = collectedCSS.get(originalFile);
        if (collected) {
          const cssBlocks: string[] = [];
          for (const call of collected.oinkCalls) {
            cssBlocks.push(call.generatedCSS);
          }
          for (const call of collected.oink2Calls) {
            cssBlocks.push(call.generatedCSS);
          }
          return cssBlocks.join('\n\n');
        }
        return '';
      }
      return null;
    },

    transform(code, id) {
      // Transform JS/TS/JSX/TSX files
      if (shouldTransformFile(id)) {
        const isDev = config.command === 'serve';
        const result = transformCode(code, id, isDev);

        if (result && (result.oinkCalls.length > 0 || result.oink2Calls.length > 0)) {
          // Store CSS for this file
          collectedCSS.set(id, {
            oinkCalls: result.oinkCalls,
            oink2Calls: result.oink2Calls,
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
        if (config.command === 'serve') {
          // In dev mode, remove the marker - styles come from virtual modules
          return {
            code: code.replace(OINK_MARKER, ''),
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
        const code = readFileSync(file, 'utf-8');
        const isDev = true;
        const { oinkCalls, oink2Calls } = findAllOinkCalls(code, file, isDev);

        if (oinkCalls.length > 0 || oink2Calls.length > 0) {
          // Update collected CSS with new content
          collectedCSS.set(file, { oinkCalls, oink2Calls });

          // Invalidate the virtual CSS module
          const virtualId = '\0' + file + VIRTUAL_CSS_SUFFIX;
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
      if (config.command !== 'build') return;

      const allCSS = getAllCollectedCSS();
      if (!allCSS) return;

      // Find CSS assets and replace the @oink marker
      for (const [_fileName, chunk] of Object.entries(bundle)) {
        if (chunk.type === 'asset' && typeof chunk.source === 'string') {
          if (chunk.source.includes('@oink')) {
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
      for (const call of collected.oink2Calls) {
        cssBlocks.push(call.generatedCSS);
      }
    }
    return cssBlocks.join('\n\n');
  }
}

export default oinkPlugin;
