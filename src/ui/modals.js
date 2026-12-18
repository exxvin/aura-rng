// Navigation + modal wiring. No game logic here.
const LOCK_CLASS = 'modal-open';

// initModals() fills this in, so openModal() can refresh the nav highlight.
let syncNav = () => {};

// Anything can open a modal by name: the sidebar, a clickable gear slot, etc.
export function openModal(name) {
  const dialog = document.getElementById(`modal-${name}`);
  if (!dialog || dialog.open) return;
  dialog.showModal();
  syncNav();
}

export function initModals() {
  const dialogs = [...document.querySelectorAll('dialog.modal')];
  const navButtons = [...document.querySelectorAll('.nav-btn')];

  // Keeps the scroll lock and the highlighted nav button matching what is open.
  function sync() {
    const open = dialogs.find((d) => d.open) ?? null;
    document.documentElement.classList.toggle(LOCK_CLASS, open !== null);
    for (const btn of navButtons) {
      // Modal buttons are active when their dialog is open; Roll when none is.
      const active = btn.dataset.modal ? open?.id === `modal-${btn.dataset.modal}` : open === null;
      btn.classList.toggle('active', active);
      if (active) btn.setAttribute('aria-current', 'page');
      else btn.removeAttribute('aria-current');
    }
  }
  syncNav = sync;

  for (const btn of navButtons) {
    btn.addEventListener('click', () => {
      if (btn.dataset.modal) openModal(btn.dataset.modal);
      else document.getElementById('roll-btn').focus(); // "Roll" is home, not a modal
    });
  }

  for (const dialog of dialogs) {
    dialog.addEventListener('close', sync); // fires for Escape, ✕ and backdrop clicks
    dialog.querySelector('[data-close]').addEventListener('click', () => dialog.close());
    // The dialog fills its card exactly, so a click whose target is the
    // dialog itself can only be a click on the dark backdrop.
    dialog.addEventListener('click', (e) => {
      if (e.target === dialog) dialog.close();
    });
  }

  sync();
}