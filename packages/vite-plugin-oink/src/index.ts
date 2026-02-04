import type { Plugin, ResolvedConfig } from 'vite';
import { shouldTransformFile, isCSSFile } from './utils.js';
import { transformCode, findOinkCalls, type OinkCall } from './transform.js';
import { readFileSync } from 'fs';

const OINK_MARKER = '@oink;';
const VIRTUAL_CSS_SUFFIX = '.oink.css';

export interface OinkPluginOptions {
  // Future options can go here
}

export function oinkPlugin(_options: OinkPluginOptions = {}): Plugin {
  let config: ResolvedConfig;
  const collectedCSS = new Map<string, OinkCall[]>();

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
        const calls = collectedCSS.get(originalFile);
        if (calls) {
          return calls.map(c => c.generatedCSS).join('\n\n');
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

        if (result && result.calls.length > 0) {
          // Store CSS for this file
          collectedCSS.set(id, result.calls);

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
        const calls = findOinkCalls(code, file, isDev);

        if (calls.length > 0) {
          // Update collected CSS with new content
          collectedCSS.set(file, calls);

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
    for (const [_filePath, calls] of collectedCSS) {
      for (const call of calls) {
        cssBlocks.push(call.generatedCSS);
      }
    }
    return cssBlocks.join('\n\n');
  }
}

export default oinkPlugin;
