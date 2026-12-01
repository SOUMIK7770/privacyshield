import { applyMasking, InMemoryTokenVault, type Finding, type MaskStyle } from '@privacyshield/core';

export type ReviewDecision =
  | { action: 'masked'; text: string; maskedCount: number }
  | { action: 'original' }
  | { action: 'cancel' };

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function buildHighlightedOriginal(text: string, findings: readonly Finding[]): string {
  if (findings.length === 0) return escapeHtml(text);
  let out = '';
  let cursor = 0;
  for (const f of findings) {
    if (f.start < cursor) continue;
    out += escapeHtml(text.slice(cursor, f.start));
    out += `<mark class="ps-hit" title="${f.type} (${Math.round(f.confidence * 100)}%)">${escapeHtml(text.slice(f.start, f.end))}</mark>`;
    cursor = f.end;
  }
  out += escapeHtml(text.slice(cursor));
  return out;
}

export class FloatingShieldBadge {
  private readonly host: HTMLDivElement;
  private readonly statusEl: HTMLSpanElement;
  private readonly countEl: HTMLSpanElement;

  constructor() {
    this.host = document.createElement('div');
    this.host.id = 'privacyshield-badge-host';
    const shadow = this.host.attachShadow({ mode: 'closed' });

    const style = document.createElement('style');
    style.textContent = `
      .ps-badge {
        position: fixed;
        right: 16px;
        bottom: 16px;
        z-index: 2147483646;
        display: flex;
        align-items: center;
        gap: 8px;
        padding: 8px 12px;
        border-radius: 999px;
        background: #0f172a;
        color: #f8fafc;
        border: 1px solid #334155;
        font-family: system-ui, -apple-system, sans-serif;
        font-size: 12px;
        box-shadow: 0 8px 24px rgba(0,0,0,0.35);
        user-select: none;
      }
      .ps-dot {
        width: 8px;
        height: 8px;
        border-radius: 50%;
        background: #22c55e;
      }
      .ps-dot.paused {
        background: #f59e0b;
      }
      .ps-count {
        color: #38bdf8;
        font-weight: 600;
      }
    `;

    const badge = document.createElement('div');
    badge.className = 'ps-badge';
    badge.innerHTML = `<span class="ps-dot"></span><span class="ps-status">PrivacyShield: Active</span><span class="ps-count">0 masked</span>`;

    this.statusEl = badge.querySelector('.ps-status') as HTMLSpanElement;
    this.countEl = badge.querySelector('.ps-count') as HTMLSpanElement;

    shadow.append(style, badge);
    (document.body ?? document.documentElement).appendChild(this.host);
  }

  update(active: boolean, maskedCount: number, firewallMode?: string): void {
    const dot = this.host.shadowRoot?.querySelector('.ps-dot');
    if (dot) {
      dot.classList.toggle('paused', !active);
    }
    const modeLabel = firewallMode ? ` (${firewallMode.toUpperCase()})` : '';
    this.statusEl.textContent = active ? `PrivacyShield: Active${modeLabel}` : 'PrivacyShield: Paused';
    this.countEl.textContent = `${maskedCount} masked`;
  }

  destroy(): void {
    this.host.remove();
  }
}

export function showPasteBanner(maskedCount: number, onUndo: () => void): void {
  const host = document.createElement('div');
  const shadow = host.attachShadow({ mode: 'closed' });

  const style = document.createElement('style');
  style.textContent = `
    .ps-banner {
      position: fixed;
      right: 16px;
      bottom: 60px;
      z-index: 2147483646;
      display: flex;
      align-items: center;
      gap: 10px;
      padding: 10px 14px;
      border-radius: 10px;
      background: #1e293b;
      color: #f8fafc;
      border: 1px solid #38bdf8;
      font-family: system-ui, -apple-system, sans-serif;
      font-size: 13px;
      box-shadow: 0 8px 24px rgba(0,0,0,0.4);
    }
    button {
      background: #38bdf8;
      color: #0f172a;
      border: none;
      border-radius: 6px;
      padding: 4px 10px;
      font-weight: 600;
      cursor: pointer;
    }
  `;

  const banner = document.createElement('div');
  banner.className = 'ps-banner';
  const label = document.createElement('span');
  label.textContent = `${maskedCount} ${maskedCount === 1 ? 'item' : 'items'} masked`;

  const undoBtn = document.createElement('button');
  undoBtn.type = 'button';
  undoBtn.textContent = 'Undo';
  undoBtn.addEventListener('click', () => {
    onUndo();
    host.remove();
  });

  banner.append(label, undoBtn);
  shadow.append(style, banner);
  (document.body ?? document.documentElement).appendChild(host);

  setTimeout(() => {
    host.remove();
  }, 8000);
}

export function showWarningBanner(message: string): void {
  const host = document.createElement('div');
  const shadow = host.attachShadow({ mode: 'closed' });
  const box = document.createElement('div');
  box.style.cssText =
    'position:fixed;right:16px;bottom:60px;z-index:2147483647;background:#7f1d1d;color:#fecaca;' +
    'border:1px solid #ef4444;border-radius:10px;padding:10px 14px;font:13px system-ui,sans-serif;' +
    'box-shadow:0 8px 24px rgba(0,0,0,0.45);';
  box.textContent = message;
  shadow.appendChild(box);
  (document.body ?? document.documentElement).appendChild(host);
  setTimeout(() => host.remove(), 6000);
}

export function showImageProgressBanner(initialText: string): {
  update: (text: string) => void;
  close: () => void;
} {
  const host = document.createElement('div');
  const shadow = host.attachShadow({ mode: 'closed' });
  const box = document.createElement('div');
  box.style.cssText =
    'position:fixed;right:16px;bottom:60px;z-index:2147483647;background:#0f172a;color:#38bdf8;' +
    'border:1px solid #38bdf8;border-radius:10px;padding:10px 14px;font:13px system-ui,sans-serif;' +
    'box-shadow:0 8px 24px rgba(0,0,0,0.45);';
  box.textContent = initialText;
  shadow.appendChild(box);
  (document.body ?? document.documentElement).appendChild(host);
  return {
    update: (text: string) => {
      box.textContent = text;
    },
    close: () => host.remove(),
  };
}

export function showImageFallbackBanner(
  reason: string,
  onUploadOriginal: () => void,
  onCancel: () => void,
): void {
  const host = document.createElement('div');
  const shadow = host.attachShadow({ mode: 'closed' });
  const box = document.createElement('div');
  box.style.cssText =
    'position:fixed;right:16px;bottom:60px;z-index:2147483647;background:#1e293b;color:#f8fafc;' +
    'border:1px solid #f59e0b;border-radius:10px;padding:10px 14px;font:13px system-ui,sans-serif;' +
    'box-shadow:0 8px 24px rgba(0,0,0,0.45);display:flex;align-items:center;gap:8px;flex-wrap:wrap;max-width:380px;';

  const msg = document.createElement('span');
  msg.textContent = `PrivacyShield: ${reason}`;

  const origBtn = document.createElement('button');
  origBtn.type = 'button';
  origBtn.textContent = 'Upload original (confirm)';
  origBtn.style.cssText =
    'background:#dc2626;color:#fff;border:none;border-radius:6px;padding:5px 10px;font-weight:600;cursor:pointer;font-size:12px;';
  origBtn.addEventListener('click', () => {
    host.remove();
    onUploadOriginal();
  });

  const cancelBtn = document.createElement('button');
  cancelBtn.type = 'button';
  cancelBtn.textContent = 'Cancel';
  cancelBtn.style.cssText =
    'background:#334155;color:#f8fafc;border:none;border-radius:6px;padding:5px 10px;font-weight:600;cursor:pointer;font-size:12px;';
  cancelBtn.addEventListener('click', () => {
    host.remove();
    onCancel();
  });

  box.append(msg, origBtn, cancelBtn);
  shadow.appendChild(box);
  (document.body ?? document.documentElement).appendChild(host);
}

export function openReviewModal(
  originalText: string,
  findings: readonly Finding[],
  initialStyle: MaskStyle,
  sessionVault?: InMemoryTokenVault,
): Promise<ReviewDecision> {
  return new Promise((resolve) => {
    const host = document.createElement('div');
    const shadow = host.attachShadow({ mode: 'closed' });

    const enabled = findings.map(() => true);
    let currentStyle: MaskStyle = initialStyle;
    let confirmOriginal = false;

    const style = document.createElement('style');
    style.textContent = `
      .ps-backdrop {
        position: fixed;
        inset: 0;
        z-index: 2147483647;
        background: rgba(15, 23, 42, 0.72);
        display: flex;
        align-items: center;
        justify-content: center;
        font-family: system-ui, -apple-system, sans-serif;
        color: #f8fafc;
      }
      .ps-modal {
        width: min(640px, 92vw);
        max-height: 86vh;
        overflow-y: auto;
        background: #0f172a;
        border: 1px solid #334155;
        border-radius: 14px;
        padding: 18px;
        box-shadow: 0 20px 50px rgba(0,0,0,0.5);
      }
      h2 { margin: 0 0 6px; font-size: 17px; }
      .ps-sub { margin: 0 0 12px; font-size: 13px; color: #94a3b8; }
      .ps-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; margin-bottom: 12px; }
      .ps-box {
        background: #1e293b;
        border: 1px solid #334155;
        border-radius: 8px;
        padding: 10px;
        font-size: 12px;
        white-space: pre-wrap;
        word-break: break-word;
        max-height: 160px;
        overflow-y: auto;
      }
      .ps-box-title { font-size: 11px; color: #94a3b8; margin-bottom: 4px; text-transform: uppercase; }
      mark.ps-hit { background: #ef4444; color: #fff; border-radius: 3px; padding: 0 2px; }
      .ps-list { display: flex; flex-direction: column; gap: 6px; margin: 10px 0; }
      .ps-item { display: flex; align-items: center; justify-content: space-between; font-size: 12px; background: #1e293b; padding: 6px 10px; border-radius: 6px; }
      .ps-controls { display: flex; align-items: center; justify-content: space-between; gap: 10px; margin-top: 14px; flex-wrap: wrap; }
      select { background: #1e293b; color: #f8fafc; border: 1px solid #475569; border-radius: 6px; padding: 6px 8px; }
      .ps-actions { display: flex; gap: 8px; }
      button { border: none; border-radius: 8px; padding: 8px 12px; font-weight: 600; cursor: pointer; font-size: 13px; }
      .btn-primary { background: #38bdf8; color: #0f172a; }
      .btn-warn { background: #334155; color: #fca5a5; }
      .btn-warn.confirm { background: #dc2626; color: #fff; }
      .btn-cancel { background: #1e293b; color: #cbd5e1; }
    `;

    const backdrop = document.createElement('div');
    backdrop.className = 'ps-backdrop';
    backdrop.innerHTML = `
      <div class="ps-modal" role="dialog" aria-modal="true">
        <h2>PrivacyShield Intercepted Sensitive Data</h2>
        <p class="ps-sub">Review detected items before anything leaves your browser.</p>
        <div class="ps-grid">
          <div>
            <div class="ps-box-title">Original</div>
            <div class="ps-box" id="ps-orig"></div>
          </div>
          <div>
            <div class="ps-box-title">Masked Preview</div>
            <div class="ps-box" id="ps-masked"></div>
          </div>
        </div>
        <div class="ps-list" id="ps-items"></div>
        <div class="ps-controls">
          <label style="font-size:12px;">
            Mask style:
            <select id="ps-style">
              <option value="partial">Partial</option>
              <option value="full">Full ([TYPE])</option>
              <option value="token">Token ([TYPE_1])</option>
            </select>
          </label>
          <div class="ps-actions">
            <button type="button" class="btn-cancel" id="ps-cancel">Cancel</button>
            <button type="button" class="btn-warn" id="ps-original">Send original</button>
            <button type="button" class="btn-primary" id="ps-send">Send masked</button>
          </div>
        </div>
      </div>
    `;

    const origEl = backdrop.querySelector('#ps-orig') as HTMLDivElement;
    const maskedEl = backdrop.querySelector('#ps-masked') as HTMLDivElement;
    const itemsEl = backdrop.querySelector('#ps-items') as HTMLDivElement;
    const styleSelect = backdrop.querySelector('#ps-style') as HTMLSelectElement;
    const cancelBtn = backdrop.querySelector('#ps-cancel') as HTMLButtonElement;
    const originalBtn = backdrop.querySelector('#ps-original') as HTMLButtonElement;
    const sendBtn = backdrop.querySelector('#ps-send') as HTMLButtonElement;

    styleSelect.value = currentStyle;

    const getActiveFindings = () => findings.filter((_, idx) => enabled[idx]);

    const computeMasked = () => {
      const active = getActiveFindings();
      const vault = currentStyle === 'token' ? (sessionVault ?? new InMemoryTokenVault()) : undefined;
      return {
        masked: applyMasking(originalText, active, currentStyle, vault),
        count: active.length,
      };
    };

    const render = () => {
      const active = getActiveFindings();
      origEl.innerHTML = buildHighlightedOriginal(originalText, active);
      maskedEl.textContent = computeMasked().masked;
    };

    findings.forEach((f, idx) => {
      const row = document.createElement('label');
      row.className = 'ps-item';
      const cb = document.createElement('input');
      cb.type = 'checkbox';
      cb.checked = true;
      cb.addEventListener('change', () => {
        enabled[idx] = cb.checked;
        render();
      });

      const left = document.createElement('span');
      left.style.display = 'flex';
      left.style.alignItems = 'center';
      left.style.gap = '8px';
      const title = document.createElement('span');
      title.textContent = `${f.type} · ${f.validator} (${Math.round(f.confidence * 100)}%)`;
      left.append(cb, title);

      const sev = document.createElement('span');
      sev.textContent = f.severity.toUpperCase();
      sev.style.color = '#94a3b8';

      row.append(left, sev);
      itemsEl.appendChild(row);
    });

    styleSelect.addEventListener('change', () => {
      currentStyle = styleSelect.value as MaskStyle;
      render();
    });

    const close = (decision: ReviewDecision) => {
      document.removeEventListener('keydown', onEsc, true);
      host.remove();
      resolve(decision);
    };

    const onEsc = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') {
        ev.preventDefault();
        ev.stopPropagation();
        close({ action: 'cancel' });
      }
    };
    document.addEventListener('keydown', onEsc, true);

    cancelBtn.addEventListener('click', () => close({ action: 'cancel' }));
    sendBtn.addEventListener('click', () => {
      const { masked, count } = computeMasked();
      close({ action: 'masked', text: masked, maskedCount: count });
    });
    originalBtn.addEventListener('click', () => {
      if (!confirmOriginal) {
        confirmOriginal = true;
        originalBtn.classList.add('confirm');
        originalBtn.textContent = 'Confirm send original?';
        return;
      }
      close({ action: 'original' });
    });

    render();
    shadow.append(style, backdrop);
    (document.body ?? document.documentElement).appendChild(host);
    sendBtn.focus();
  });
}
