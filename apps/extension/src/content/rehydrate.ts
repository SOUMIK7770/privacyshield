import type { Vault } from '@privacyshield/core';
import type { SiteConfig } from './sites.js';

function rehydrateSubtree(root: Node, vault: Vault): void {
  if (vault.size() === 0) return;

  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let node: Node | null;
  while ((node = walker.nextNode()) !== null) {
    const parent = node.parentElement;
    if (
      parent &&
      (parent.tagName === 'TEXTAREA' ||
        parent.tagName === 'INPUT' ||
        parent.tagName === 'SCRIPT' ||
        parent.tagName === 'STYLE' ||
        parent.isContentEditable)
    ) {
      continue;
    }
    const text = node.textContent ?? '';
    if (!text.includes('[')) continue;
    const replaced = vault.rehydrateText(text);
    if (replaced !== text) {
      node.textContent = replaced;
    }
  }
}

/**
 * Observes AI response containers and rehydrates tokens like [PERSON_1] in the
 * displayed DOM only (never in inputs or network payloads). Auto-clears on tab close.
 */
export function setupResponseRehydration(site: SiteConfig, vault: Vault): void {
  const selector = site.responseContainerSelectors.join(', ');
  if (!selector) return;

  const observer = new MutationObserver((mutations) => {
    if (vault.size() === 0) return;
    for (const m of mutations) {
      for (const added of m.addedNodes) {
        if (added instanceof HTMLElement) {
          if (added.matches(selector) || added.closest(selector)) {
            rehydrateSubtree(added, vault);
          } else {
            added.querySelectorAll(selector).forEach((el) => rehydrateSubtree(el, vault));
          }
        } else if (added.nodeType === Node.TEXT_NODE && m.target instanceof HTMLElement) {
          if (m.target.closest(selector)) {
            rehydrateSubtree(m.target, vault);
          }
        }
      }
    }
  });

  const startObserving = () => {
    const target = document.body ?? document.documentElement;
    if (target) {
      observer.observe(target, { childList: true, subtree: true });
    }
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', startObserving, { once: true });
  } else {
    startObserving();
  }

  // Auto-clear in-memory vault on tab close / navigation away.
  window.addEventListener('pagehide', () => vault.clear());
  window.addEventListener('beforeunload', () => vault.clear());
}
