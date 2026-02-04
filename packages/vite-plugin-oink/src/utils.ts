/**
 * Generate a simple hash from a string
 */
export function simpleHash(str: string): string {
  let hash = 0;
  for (let i = 0; i < str.length; i++) {
    const char = str.charCodeAt(i);
    hash = ((hash << 5) - hash) + char;
    hash = hash & hash;
  }
  return Math.abs(hash).toString(36).slice(0, 6);
}

/**
 * Generate a class name based on file path and content
 */
export function generateClassName(
  filePath: string,
  css: string,
  index: number,
  isDev: boolean
): string {
  const hash = simpleHash(css + filePath + index);

  if (isDev) {
    // Human-readable class name in dev: FileName_hash
    // Extract filename from path
    const parts = filePath.split('/');
    const fileNameWithExt = parts[parts.length - 1];
    const fileName = fileNameWithExt.replace(/\.[^.]+$/, '');
    // Remove non-alphanumeric chars and limit length
    const safeName = fileName.replace(/[^a-zA-Z0-9]/g, '').slice(0, 12);
    return `${safeName}_${hash}`;
  }

  // Shorter class name in production
  return `o_${hash}`;
}

/**
 * Check if a file is a JS/TS/JSX/TSX file that should be transformed
 */
export function shouldTransformFile(id: string): boolean {
  return /\.(js|ts|jsx|tsx)$/.test(id) && !id.includes('node_modules');
}

/**
 * Check if a file is a CSS file
 */
export function isCSSFile(id: string): boolean {
  return /\.css$/.test(id) && !id.includes('node_modules');
}

