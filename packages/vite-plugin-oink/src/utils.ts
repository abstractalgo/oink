/**
 * Generate a simple hash from a string
 */
export function simpleHash(str: string): string {
  let hash = 0;
  for (let i = 0; i < str.length; i++) {
    const char = str.charCodeAt(i);
    hash = (hash << 5) - hash + char;
    hash = hash & hash;
  }
  return Math.abs(hash).toString(36).slice(0, 6);
}

/**
 * Generate a class name based on file path and content
 * @param originalClassName - For oinkz(), the original class name (e.g., "container") to include in dev names
 */
export function generateClassName(
  filePath: string,
  css: string,
  index: number,
  isDev: boolean,
  originalClassName?: string,
): string {
  const hash = simpleHash(css + filePath + index);

  if (isDev) {
    // Human-readable class name in dev
    if (originalClassName) {
      // For oinkz(): use original class name + hash (e.g., "red_abc123")
      const safeName = originalClassName
        .replace(/[^a-zA-Z0-9_-]/g, "")
        .slice(0, 20);
      return `${safeName}_${hash}`;
    } else {
      // For oink(): use FileName_hash
      const parts = filePath.split("/");
      const fileNameWithExt = parts[parts.length - 1];
      const fileName = fileNameWithExt.replace(/\.[^.]+$/, "");
      const safeName = fileName.replace(/[^a-zA-Z0-9]/g, "").slice(0, 12);
      return `${safeName}_${hash}`;
    }
  }

  // Shorter class name in production
  return `o_${hash}`;
}

/**
 * Check if a file is a JS/TS/JSX/TSX file that should be transformed
 */
export function shouldTransformFile(id: string): boolean {
  return /\.(js|ts|jsx|tsx)$/.test(id) && !id.includes("node_modules");
}

/**
 * Check if a file is a CSS file
 */
export function isCSSFile(id: string): boolean {
  return /\.css$/.test(id) && !id.includes("node_modules");
}
