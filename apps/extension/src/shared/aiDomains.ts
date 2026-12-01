export const DEFAULT_AI_DOMAINS: readonly string[] = [
  'api.openai.com',
  'chatgpt.com/backend-api',
  'chat.openai.com/backend-api',
  'claude.ai/api',
  'generativelanguage.googleapis.com',
  'gemini.google.com/_/BardChatUi',
  'www.perplexity.ai/rest',
  'perplexity.ai/rest',
  'localhost',
  '127.0.0.1',
];

export const DEFAULT_BLOB_PASSTHROUGH_HOSTS: readonly string[] = [
  'files.oaiusercontent.com',
  'blob.core.windows.net',
  'openaiusercontent.com',
];

export function isBlobPassthroughHost(
  urlStr: string,
  hosts: readonly string[] = DEFAULT_BLOB_PASSTHROUGH_HOSTS,
  baseHref = 'http://localhost',
): boolean {
  try {
    const host = new URL(urlStr, baseHref).hostname.toLowerCase();
    return hosts.some((h) => {
      const p = h.trim().toLowerCase();
      return p.length > 0 && (host === p || host.endsWith(`.${p}`));
    });
  } catch {
    return false;
  }
}

export function matchesAiDomain(
  urlStr: string,
  domains: readonly string[],
  baseHref = 'http://localhost',
): boolean {
  try {
    const parsed = new URL(urlStr, baseHref);
    const hostAndPath = `${parsed.hostname}${parsed.pathname}`.toLowerCase();
    const host = parsed.hostname.toLowerCase();

    return domains.some((d) => {
      const pattern = d.trim().toLowerCase().replace(/^https?:\/\//, '');
      if (!pattern) return false;
      if (pattern.includes('/')) {
        return hostAndPath.startsWith(pattern);
      }
      return host === pattern || host.endsWith(`.${pattern}`);
    });
  } catch {
    return false;
  }
}
