export interface SiteConfig {
  id: string;
  label: string;
  hostPatterns: readonly string[];
  inputSelectors: readonly string[];
  sendButtonSelectors: readonly string[];
  responseContainerSelectors: readonly string[];
}

export const SUPPORTED_SITES: readonly SiteConfig[] = [
  {
    id: 'chatgpt',
    label: 'ChatGPT (chatgpt.com)',
    hostPatterns: ['chatgpt.com', 'chat.openai.com'],
    inputSelectors: [
      'div.ProseMirror[contenteditable="true"]',
      'div[contenteditable="true"][id="prompt-textarea"]',
      '#prompt-textarea[contenteditable="true"]',
      '#prompt-textarea',
      'div[contenteditable="true"]',
    ],
    sendButtonSelectors: [
      'button[data-testid="send-button"]',
      'button[aria-label="Send prompt"]',
      'button[aria-label="Send message"]',
      'button[type="submit"]',
    ],
    responseContainerSelectors: ['[data-message-author-role="assistant"]', 'main'],
  },
  {
    id: 'claude',
    label: 'Claude (claude.ai)',
    hostPatterns: ['claude.ai'],
    inputSelectors: ['div.ProseMirror[contenteditable="true"]', 'div[contenteditable="true"]'],
    sendButtonSelectors: [
      'button[aria-label="Send Message"]',
      'button[aria-label="Send message"]',
    ],
    responseContainerSelectors: ['div.font-claude-message', 'main'],
  },
  {
    id: 'gemini',
    label: 'Gemini (gemini.google.com)',
    hostPatterns: ['gemini.google.com'],
    inputSelectors: ['rich-textarea div[contenteditable="true"]', 'div[contenteditable="true"]'],
    sendButtonSelectors: [
      'button[aria-label="Send message"]',
      'button.send-button',
    ],
    responseContainerSelectors: ['model-response', 'main'],
  },
  {
    id: 'perplexity',
    label: 'Perplexity (www.perplexity.ai)',
    hostPatterns: ['www.perplexity.ai', 'perplexity.ai'],
    inputSelectors: ['textarea[placeholder*="Ask"]', 'textarea', 'div[contenteditable="true"]'],
    sendButtonSelectors: [
      'button[aria-label="Submit"]',
      'button[type="submit"]',
    ],
    responseContainerSelectors: ['.prose', 'main'],
  },
  {
    id: 'localhost',
    label: 'Localhost Demo (localhost / 127.0.0.1)',
    hostPatterns: ['localhost', '127.0.0.1'],
    inputSelectors: ['textarea', 'input[type="text"]', '[contenteditable="true"]'],
    sendButtonSelectors: ['button[type="submit"]', 'button[data-send]', 'button#send'],
    responseContainerSelectors: ['#ai-response', '[data-ai-response]', '.ai-response'],
  },
];

export function getSiteConfig(hostname: string): SiteConfig | null {
  const host = hostname.toLowerCase();
  for (const site of SUPPORTED_SITES) {
    if (site.hostPatterns.some((p) => host === p || host.endsWith(`.${p}`))) {
      return site;
    }
  }
  return null;
}

function isElementVisible(el: HTMLElement): boolean {
  if (el.getAttribute('aria-hidden') === 'true') return false;
  if (el.style.display === 'none' || el.style.visibility === 'hidden') return false;
  if (typeof getComputedStyle === 'function') {
    try {
      const cs = getComputedStyle(el);
      if (cs.display === 'none' || cs.visibility === 'hidden') return false;
    } catch {
      // Ignore in non-DOM test envs
    }
  }
  return true;
}

export function findPromptInputWithSelector(
  site: SiteConfig,
): { el: HTMLElement; selector: string } | null {
  for (const sel of site.inputSelectors) {
    const candidates = document.querySelectorAll<HTMLElement>(sel);
    for (const el of candidates) {
      if (isElementVisible(el)) return { el, selector: sel };
    }
  }
  return null;
}

export function findPromptInput(site: SiteConfig): HTMLElement | null {
  return findPromptInputWithSelector(site)?.el ?? null;
}

export function findSendButton(site: SiteConfig): HTMLButtonElement | null {
  for (const sel of site.sendButtonSelectors) {
    const btn = document.querySelector<HTMLButtonElement>(sel);
    if (btn) return btn;
  }
  return null;
}

export function matchesSiteInputWithSelector(
  target: EventTarget | null,
  site: SiteConfig,
): { el: HTMLElement; selector: string } | null {
  if (!(target instanceof HTMLElement)) return null;
  for (const sel of site.inputSelectors) {
    const match = target.closest<HTMLElement>(sel);
    if (match && isElementVisible(match)) return { el: match, selector: sel };
  }
  return null;
}

export function matchesSiteInput(target: EventTarget | null, site: SiteConfig): HTMLElement | null {
  return matchesSiteInputWithSelector(target, site)?.el ?? null;
}

export function matchesSiteSendButton(
  target: EventTarget | null,
  site: SiteConfig,
): HTMLButtonElement | null {
  if (!(target instanceof HTMLElement)) return null;
  for (const sel of site.sendButtonSelectors) {
    const match = target.closest<HTMLButtonElement>(sel);
    if (match) return match;
  }
  return null;
}
