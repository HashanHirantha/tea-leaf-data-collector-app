import path from 'node:path';

/**
 * Validates that an archive-relative path contains no leading slashes,
 * Windows drive letters, backslashes, or `..` traversal segments.
 * Mirrors `FileStorageService.validateSafeRelativePath`.
 * @param {string} rawPath
 * @returns {string} normalized forward-slash relative path
 */
export function validateSafeRelativePath(rawPath) {
  if (typeof rawPath !== 'string' || rawPath.trim().length === 0) {
    throw new Error('Archive entry path cannot be empty.');
  }

  const normalized = rawPath.replaceAll('\\', '/').trim();
  if (normalized.startsWith('/') || normalized.includes(':')) {
    throw new Error(`Unsafe absolute or drive-prefixed path: "${rawPath}"`);
  }

  const segments = normalized.split('/').filter((s) => s.length > 0);
  if (segments.length === 0) {
    throw new Error(`Invalid archive entry path: "${rawPath}"`);
  }

  for (const seg of segments) {
    if (seg === '.' || seg === '..') {
      throw new Error(`Path traversal segment rejected: "${rawPath}"`);
    }
  }

  return segments.join('/');
}

/**
 * Resolves a validated relative path strictly underneath `rootDir`.
 * @param {string} rootDir
 * @param {string} relativePath
 */
export function resolveSafeChildPath(rootDir, relativePath) {
  const safeRel = validateSafeRelativePath(relativePath);
  const absRoot = path.resolve(rootDir);
  const target = path.resolve(absRoot, ...safeRel.split('/'));
  if (!target.startsWith(absRoot + path.sep) && target !== absRoot) {
    throw new Error(`Resolved path escapes root storage: "${relativePath}"`);
  }
  return target;
}
