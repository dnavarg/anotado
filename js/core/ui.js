/**
 * Utilidades compartidas de interfaz:
 * - Diálogos modales nativos (<dialog>) con fallback de closedby y animación top-layer.
 * - Notificaciones toast en Top Layer (popover="manual") con pausa al enfocar/hover.
 * - Sincronización ARIA de :user-invalid con fallback para navegadores sin soporte.
 */

import { t } from './i18n.js';
import { renderIcon } from './icons.js';

let dialogInitialized = false;
let supportsDisplayTransition;
let activeConfirmFinish = null;

export function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function canTransitionDisplay() {
  if (supportsDisplayTransition !== undefined) return supportsDisplayTransition;
  if (!window.CSS?.supports?.('transition-behavior', 'allow-discrete') || !document.body) {
    return false;
  }
  const probe = document.createElement('div');
  probe.style.cssText = 'transition: display 1s allow-discrete !important; display: block;';
  document.body.appendChild(probe);
  getComputedStyle(probe).display;
  probe.style.display = 'none';
  supportsDisplayTransition = getComputedStyle(probe).display === 'block';
  probe.remove();
  return supportsDisplayTransition;
}

function supportsTopLayerExit() {
  return Boolean(window.CSS?.supports?.('overlay', 'auto') && canTransitionDisplay());
}

function mountToastRoot(root) {
  if (!root) return;
  const dialog = document.getElementById('modal-root');
  const targetParent = dialog && dialog.open ? dialog : document.body;

  if (root.parentElement !== targetParent) {
    if (typeof root.hidePopover === 'function') {
      try {
        if (root.matches(':popover-open')) root.hidePopover();
      } catch {
        // Ignorar si ya está cerrado
      }
    }
    targetParent.appendChild(root);
  }

  if (typeof root.showPopover === 'function') {
    try {
      if (!root.matches(':popover-open')) {
        root.showPopover();
      }
    } catch {
      // Fallback en entornos sin Popover API
    }
  }
}

function restoreToastRootToBody() {
  const root = document.getElementById('toast-root');
  if (!root) return;
  const dialog = document.getElementById('modal-root');
  if (dialog && root.parentElement === dialog) {
    if (typeof root.hidePopover === 'function') {
      try {
        if (root.matches(':popover-open')) root.hidePopover();
      } catch {
        // Ignorar
      }
    }
    document.body.appendChild(root);
    if (root.children.length > 0 && typeof root.showPopover === 'function') {
      try {
        if (!root.matches(':popover-open')) root.showPopover();
      } catch {
        // Ignorar
      }
    }
  }
}

function ensureDialogSetup(dialog) {
  if (dialogInitialized || !dialog) return;
  dialogInitialized = true;

  // Fallback de light-dismiss (closedby="any") para Safari y navegadores sin soporte
  if (!('closedBy' in HTMLDialogElement.prototype)) {
    const isOutside = (e) => {
      if (e.target?.closest?.('#toast-root')) return false;
      const r = dialog.getBoundingClientRect();
      return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
    };
    let pressedOutside = false;
    dialog.addEventListener('pointerdown', (e) => {
      pressedOutside = isOutside(e);
    });
    dialog.addEventListener('pointerup', (e) => {
      if (pressedOutside && isOutside(e)) {
        closeModal('cancel');
      }
      pressedOutside = false;
    });
  }

  // Interceptar cancel (Esc / gesto atrás) para animar salida donde falte overlay/display transition
  dialog.addEventListener('cancel', (event) => {
    if (!supportsTopLayerExit()) {
      event.preventDefault();
      closeModal('cancel');
    }
  });

  dialog.addEventListener('close', () => {
    const val = dialog.returnValue;
    dialog.returnValue = '';
    if (typeof activeConfirmFinish === 'function') {
      const finish = activeConfirmFinish;
      activeConfirmFinish = null;
      finish(val === 'confirm');
    }
    if (!dialog.open) {
      restoreToastRootToBody();
      dialog.innerHTML = '';
    }
  });
}

/**
 * Muestra un toast en el Top Layer (popover="manual") con botón explícito de cierre
 * y pausa automática al recibir foco o puntero.
 * @param {string} message
 * @param {number|{durationMs?: number, actionLabel?: string, onAction?: Function}} [options]
 */
export function showToast(message, options = 2800) {
  const root = document.getElementById('toast-root');
  if (!root) return;

  const opts = typeof options === 'number' ? { durationMs: options } : (options || {});
  const durationMs = opts.durationMs ?? 3000;

  mountToastRoot(root);

  const el = document.createElement('div');
  el.className = 'toast';

  const textSpan = document.createElement('span');
  textSpan.className = 'toast-text';
  textSpan.textContent = message;
  el.appendChild(textSpan);

  const actionsWrap = document.createElement('div');
  actionsWrap.className = 'toast-actions';

  let timerId = null;
  let remainingMs = durationMs;
  let startedAt = 0;

  const removeToast = () => {
    if (timerId) clearTimeout(timerId);
    el.remove();
    if (root.children.length === 0 && typeof root.hidePopover === 'function') {
      try {
        if (root.matches(':popover-open')) root.hidePopover();
      } catch {
        // Ignorar si ya está cerrado
      }
    }
  };

  const startTimer = () => {
    if (remainingMs <= 0) return;
    clearTimeout(timerId);
    startedAt = Date.now();
    timerId = setTimeout(removeToast, remainingMs);
  };

  const pauseTimer = () => {
    if (remainingMs <= 0 || !timerId) return;
    clearTimeout(timerId);
    timerId = null;
    remainingMs = Math.max(400, remainingMs - (Date.now() - startedAt));
  };

  if (opts.actionLabel && typeof opts.onAction === 'function') {
    const actionBtn = document.createElement('button');
    actionBtn.type = 'button';
    actionBtn.className = 'toast-action';
    actionBtn.textContent = opts.actionLabel;
    actionBtn.addEventListener('click', () => {
      removeToast();
      opts.onAction();
    });
    actionsWrap.appendChild(actionBtn);
  }

  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.className = 'toast-close';
  closeBtn.setAttribute('aria-label', t('app.close'));
  closeBtn.textContent = '✕';
  closeBtn.addEventListener('click', removeToast);
  actionsWrap.appendChild(closeBtn);

  el.appendChild(actionsWrap);

  if (durationMs > 0) {
    el.addEventListener('mouseenter', pauseTimer);
    el.addEventListener('mouseleave', startTimer);
    el.addEventListener('focusin', pauseTimer);
    el.addEventListener('focusout', startTimer);
    startTimer();
  }

  root.appendChild(el);

  if (typeof document.ariaNotify === 'function') {
    const announcement = opts.actionLabel ? `${message}. ${opts.actionLabel}` : message;
    try {
      document.ariaNotify(announcement);
    } catch {
      // Silenciar si el agente de usuario no lo permite
    }
  }
}

export function openModal(title, bodyHtml, { icon = null } = {}) {
  const dialog = document.getElementById('modal-root');
  if (!dialog) return;

  ensureDialogSetup(dialog);
  dialog.removeAttribute('data-closing');
  dialog.returnValue = '';

  if (typeof activeConfirmFinish === 'function') {
    const prevFinish = activeConfirmFinish;
    activeConfirmFinish = null;
    prevFinish(false);
  }

  restoreToastRootToBody();

  const iconHtml = icon ? renderIcon(icon, 'md') : '';

  dialog.innerHTML = `
    <div class="modal-card">
      <div class="modal-header">
        <h2 id="modal-title" class="modal-title">${iconHtml}<span>${escapeHtml(title)}</span></h2>
        <button type="button" class="btn-icon" id="modal-close-btn" aria-label="${escapeHtml(t('app.close'))}">✕</button>
      </div>
      <div id="modal-body">${bodyHtml}</div>
    </div>
  `;

  if (!dialog.open && typeof dialog.showModal === 'function') {
    dialog.showModal();
  }

  const toastRoot = document.getElementById('toast-root');
  if (toastRoot && toastRoot.children.length > 0) {
    mountToastRoot(toastRoot);
  }

  const closeBtn = document.getElementById('modal-close-btn');
  if (closeBtn) {
    closeBtn.addEventListener('click', () => closeModal('cancel'));
  }

  const firstControl = dialog.querySelector('#modal-body input:not([type="hidden"]), #modal-body select, #modal-body textarea, #modal-body [autofocus]');
  if (firstControl && typeof firstControl.focus === 'function') {
    firstControl.focus();
  }
}

export async function closeModal(returnValue = '') {
  const dialog = document.getElementById('modal-root');
  if (!dialog || !dialog.open) return;

  if (!supportsTopLayerExit() && typeof dialog.getAnimations === 'function') {
    dialog.setAttribute('data-closing', '');
    const animations = dialog.getAnimations({ subtree: true });
    if (animations.length > 0) {
      await Promise.race([
        Promise.allSettled(animations.map((a) => a.finished)),
        new Promise((r) => setTimeout(r, 400))
      ]);
    }
    if (!dialog.hasAttribute('data-closing')) return;
    dialog.removeAttribute('data-closing');
  }

  if (dialog.open) {
    dialog.close(returnValue);
  }
}

/**
 * Diálogo de confirmación nativo con <dialog> y <form method="dialog">.
 * En acciones destructivas enfoca el botón seguro (Cancelar) por defecto.
 * @returns {Promise<boolean>}
 */
export function confirmModal({ title, message, confirmLabel = 'Eliminar', cancelLabel = 'Cancelar', danger = true }) {
  return new Promise((resolve) => {
    let settled = false;
    const settle = (value) => {
      if (settled) return;
      settled = true;
      resolve(value);
    };

    const html = `
      <form method="dialog" id="confirm-dialog-form">
        <p style="margin: 0 0 18px; color: var(--text-muted); font-size: 1rem;">
          ${escapeHtml(message)}
        </p>
        <div style="display: flex; gap: 10px; justify-content: flex-end;">
          <button type="submit" value="cancel" class="btn btn-ghost" id="confirm-cancel-btn" ${danger ? 'autofocus' : ''}>${escapeHtml(cancelLabel)}</button>
          <button type="submit" value="confirm" class="btn ${danger ? 'btn-danger' : 'btn-primary'}" id="confirm-ok-btn" ${!danger ? 'autofocus' : ''}>${escapeHtml(confirmLabel)}</button>
        </div>
      </form>
    `;

    openModal(title, html);
    activeConfirmFinish = settle;

    const cancelBtn = document.getElementById('confirm-cancel-btn');
    const okBtn = document.getElementById('confirm-ok-btn');
    const form = document.getElementById('confirm-dialog-form');

    if (form) {
      form.addEventListener('submit', (e) => {
        e.preventDefault();
        const val = e.submitter?.value || 'cancel';
        closeModal(val);
      });
    }
    if (cancelBtn) {
      cancelBtn.addEventListener('click', (e) => {
        e.preventDefault();
        closeModal('cancel');
      });
    }
    if (okBtn) {
      okBtn.addEventListener('click', (e) => {
        e.preventDefault();
        closeModal('confirm');
      });
    }
  });
}

/**
 * Sincroniza aria-invalid con el estado :user-invalid de CSS
 * (e implementa respaldo WeakMap cuando el navegador no soporta :user-invalid).
 */
export function initFormValidationSync() {
  const supportsUserInvalid = typeof CSS !== 'undefined' && CSS.supports?.('selector(:user-invalid)');
  const dirtyState = new WeakMap();

  const syncNative = (el) => {
    if (!el.matches?.('input, select, textarea')) return;
    if (el.type === 'checkbox' || el.type === 'radio' || el.type === 'file') return;
    const invalid = el.matches(':user-invalid');
    el.setAttribute('aria-invalid', invalid ? 'true' : 'false');
  };

  const syncFallback = (el, eventType) => {
    if (!el.matches?.('input, select, textarea') || !el.checkValidity) return;
    if (el.type === 'checkbox' || el.type === 'radio' || el.type === 'file') return;

    const update = () => {
      const isValid = el.validity.valid;
      el.classList.toggle('user-invalid-fallback', !isValid);
      el.classList.toggle('user-valid-fallback', isValid);
      el.setAttribute('aria-invalid', isValid ? 'false' : 'true');
    };

    if (eventType === 'invalid') {
      dirtyState.set(el, { hasInteracted: true, hasBlurred: true });
      update();
      return;
    }

    const state = dirtyState.get(el) || { hasInteracted: false, hasBlurred: false };
    if (eventType === 'input' || eventType === 'change') {
      state.hasInteracted = true;
      dirtyState.set(el, state);
      if (state.hasBlurred) update();
    } else if (eventType === 'blur') {
      state.hasBlurred = true;
      dirtyState.set(el, state);
      if (state.hasInteracted) update();
    }
  };

  const handler = (event) => {
    if (supportsUserInvalid) {
      syncNative(event.target);
    } else {
      syncFallback(event.target, event.type);
    }
  };

  document.addEventListener('blur', handler, true);
  document.addEventListener('input', handler);
  document.addEventListener('change', handler, true);
  document.addEventListener('invalid', handler, true);
}
