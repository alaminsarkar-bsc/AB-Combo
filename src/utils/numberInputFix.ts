// Global enhancement for controlled <input type="number"> elements across the app:
// 1. Clicking/focusing an input whose value is "0" clears it visually (showing a subtle "0" placeholder)
//    so users can immediately type a new amount without getting stuck with a leading zero.
// 2. Pressing Backspace/Delete/Cut to clear the last digit prevents React's controlled "0" (or min="1" "1")
//    from snapping right back while the user is still editing.
// 3. Blurring an untouched empty input (or pressing Enter on a required min<=0 input) safely restores
//    its underlying numeric value ("0" or "1") so form validation and calculations stay exact.

let installed = false;

const nativeValueSetter = Object.getOwnPropertyDescriptor(
  HTMLInputElement.prototype,
  'value'
)?.set;

const savedPlaceholders = new WeakMap<HTMLInputElement, string | null>();
const clearedFallbackValue = new WeakMap<HTMLInputElement, string>();
const prevValues = new WeakMap<HTMLInputElement, string>();
const lastInputTypes = new WeakMap<HTMLInputElement, string>();
const lastKeys = new WeakMap<HTMLInputElement, string>();
const pendingRafs = new WeakMap<HTMLInputElement, number>();
const pendingTimers = new WeakMap<HTMLInputElement, number>();

function isEditableNumberInput(target: EventTarget | null): target is HTMLInputElement {
  return (
    target instanceof HTMLInputElement &&
    target.type === 'number' &&
    !target.readOnly &&
    !target.disabled
  );
}

function setDomValueSilently(el: HTMLInputElement, value: string): void {
  if (nativeValueSetter) {
    nativeValueSetter.call(el, value);
  } else {
    el.value = value;
  }
}

function applyTempPlaceholder(el: HTMLInputElement, fallback: string): void {
  if (!savedPlaceholders.has(el)) {
    savedPlaceholders.set(el, el.getAttribute('placeholder'));
  }
  const existing = el.getAttribute('placeholder');
  if (!existing || existing.trim() === '') {
    el.setAttribute('placeholder', fallback);
  }
}

function restorePlaceholder(el: HTMLInputElement): void {
  if (!savedPlaceholders.has(el)) return;
  const orig = savedPlaceholders.get(el);
  savedPlaceholders.delete(el);
  if (orig === null || orig === undefined) {
    el.removeAttribute('placeholder');
  } else {
    el.setAttribute('placeholder', orig);
  }
}

function clearPendingCleanup(el: HTMLInputElement): void {
  const raf = pendingRafs.get(el);
  if (raf !== undefined) {
    cancelAnimationFrame(raf);
    pendingRafs.delete(el);
  }
  const timer = pendingTimers.get(el);
  if (timer !== undefined) {
    clearTimeout(timer);
    pendingTimers.delete(el);
  }
}

function clearVisuallyIfSnappedBack(el: HTMLInputElement, prevVal: string): void {
  if (document.activeElement !== el || !el.isConnected) return;
  const current = el.value;
  if (current === '0') {
    clearedFallbackValue.set(el, '0');
    applyTempPlaceholder(el, '0');
    setDomValueSilently(el, '');
    return;
  }
  // Handle min>=1 inputs (e.g. carton quantity) whose onChange snaps empty back to "1"
  const minNum = el.min === '' ? NaN : Number(el.min);
  if (current === '1' && prevVal === '1' && !Number.isNaN(minNum) && minNum >= 1) {
    clearedFallbackValue.set(el, '1');
    applyTempPlaceholder(el, '1');
    setDomValueSilently(el, '');
  }
}

function restoreIfCleared(el: HTMLInputElement, forceForSubmit = false): void {
  const fallback = clearedFallbackValue.get(el);
  if (fallback === undefined) return;
  if (el.value === '') {
    if (forceForSubmit) {
      // Only restore on submit when the fallback value actually satisfies min constraint
      const minNum = el.min === '' ? NaN : Number(el.min);
      const fallbackNum = Number(fallback);
      if (!Number.isNaN(minNum) && fallbackNum < minNum) {
        return;
      }
    }
    setDomValueSilently(el, fallback);
  }
  if (!forceForSubmit) {
    clearedFallbackValue.delete(el);
    restorePlaceholder(el);
  }
}

export function installSmartNumberInputs(): void {
  if (installed || typeof document === 'undefined') return;
  installed = true;

  document.addEventListener(
    'focusin',
    (e) => {
      if (!isEditableNumberInput(e.target)) return;
      const el = e.target;
      prevValues.set(el, el.value);
      // Clear plain "0" on focus so user can type or backspace freely without sticky zero
      if (el.value === '0') {
        clearedFallbackValue.set(el, '0');
        applyTempPlaceholder(el, '0');
        setDomValueSilently(el, '');
      }
    },
    true
  );

  document.addEventListener(
    'focusout',
    (e) => {
      if (!isEditableNumberInput(e.target)) return;
      const el = e.target;
      clearPendingCleanup(el);
      lastKeys.delete(el);
      lastInputTypes.delete(el);
      prevValues.delete(el);
      restoreIfCleared(el, false);
    },
    true
  );

  document.addEventListener(
    'keydown',
    (e) => {
      if (!isEditableNumberInput(e.target)) return;
      const el = e.target;
      lastKeys.set(el, e.key);
      prevValues.set(el, el.value);

      if (e.key === 'Enter') {
        restoreIfCleared(el, true);
      }
    },
    true
  );

  document.addEventListener(
    'beforeinput',
    (e) => {
      if (!isEditableNumberInput(e.target)) return;
      const el = e.target;
      prevValues.set(el, el.value);
      lastInputTypes.set(el, (e as InputEvent).inputType || '');
    },
    true
  );

  document.addEventListener(
    'input',
    (e) => {
      if (!isEditableNumberInput(e.target)) return;
      const el = e.target;
      clearPendingCleanup(el);

      const inputType = (e as InputEvent).inputType || lastInputTypes.get(el) || '';
      const lastKey = lastKeys.get(el) || '';
      const prevVal = prevValues.get(el) || '';
      lastInputTypes.delete(el);

      const isArrowStep = lastKey === 'ArrowUp' || lastKey === 'ArrowDown';
      const isDeleteAction =
        !isArrowStep &&
        (inputType
          ? inputType.startsWith('delete') || inputType === 'historyUndo'
          : lastKey === 'Backspace' || lastKey === 'Delete');

      // Update stored previous value for the next keystroke
      prevValues.set(el, el.value);

      if (el.value !== '' && el.value !== '0' && el.value !== '1') {
        clearedFallbackValue.delete(el);
        restorePlaceholder(el);
        return;
      }

      if (!isDeleteAction) {
        // User explicitly typed "0", "0.5", "1", etc. — respect their input
        if (el.value !== '') {
          clearedFallbackValue.delete(el);
          restorePlaceholder(el);
        }
        return;
      }

      // Immediately after React finishes its synchronous controlled-value restore,
      // re-clear back to "" so the zero does not stay stuck.
      queueMicrotask(() => {
        clearVisuallyIfSnappedBack(el, prevVal);
      });
      const raf = requestAnimationFrame(() => {
        pendingRafs.delete(el);
        clearVisuallyIfSnappedBack(el, prevVal);
      });
      pendingRafs.set(el, raf);
      const timer = window.setTimeout(() => {
        pendingTimers.delete(el);
        clearVisuallyIfSnappedBack(el, prevVal);
      }, 0);
      pendingTimers.set(el, timer);
    },
    true
  );

  document.addEventListener(
    'submit',
    (e) => {
      if (!(e.target instanceof HTMLFormElement)) return;
      const inputs = e.target.querySelectorAll('input[type="number"]');
      inputs.forEach((node) => {
        if (node instanceof HTMLInputElement) {
          restoreIfCleared(node, true);
        }
      });
    },
    true
  );
}
