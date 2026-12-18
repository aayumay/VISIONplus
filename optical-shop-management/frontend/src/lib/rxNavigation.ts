export const RX_FIELD_ORDER = [
  'odDvSph',
  'odNvSph',
  'odDvCyl',
  'odNvCyl',
  'odDvAxis',
  'odNvAxis',
  'odDvVa',
  'odNvVa',
  'osDvSph',
  'osNvSph',
  'osDvCyl',
  'osNvCyl',
  'osDvAxis',
  'osNvAxis',
  'osDvVa',
  'osNvVa',
  'addRight',
  'addLeft',
  'pd',
  'nearPd',
  'rxNotes',
] as const;

export type RxFieldKey = (typeof RX_FIELD_ORDER)[number];

function isFocusableRxElement(
  el: Element
): el is HTMLInputElement | HTMLTextAreaElement {
  if (el instanceof HTMLInputElement) {
    if (el.disabled || el.type === 'hidden') return false;
  } else if (el instanceof HTMLTextAreaElement) {
    if (el.disabled) return false;
  } else {
    return false;
  }

  if (el.hidden || el.getAttribute('aria-hidden') === 'true') {
    return false;
  }

  if (typeof window !== 'undefined') {
    const style = window.getComputedStyle(el);
    if (style.display === 'none' || style.visibility === 'hidden') {
      return false;
    }
    if (el.getClientRects().length === 0) {
      return false;
    }
  }

  return true;
}

function focusAndSelectElement(
  target: HTMLInputElement | HTMLTextAreaElement
): void {
  target.focus();
  if (target instanceof HTMLTextAreaElement || target.type !== 'date') {
    target.select();
  }
}

export function advanceRxFocus<T extends string>(params: {
  container: HTMLElement | null;
  fieldOrder: readonly T[];
  currentKey: T;
  direction: 1 | -1;
  afterLastTarget?: () => HTMLElement | null;
}): void {
  const { container, fieldOrder, currentKey, direction, afterLastTarget } =
    params;

  requestAnimationFrame(() => {
    if (!container) return;
    const currentIndex = fieldOrder.indexOf(currentKey);
    if (currentIndex === -1) return;

    let nextIndex = currentIndex + direction;
    while (nextIndex >= 0 && nextIndex < fieldOrder.length) {
      const nextKey = fieldOrder[nextIndex];
      const candidate = container.querySelector<HTMLElement>(
        `[data-rx-field="${nextKey}"]`
      );
      if (candidate && isFocusableRxElement(candidate)) {
        focusAndSelectElement(candidate);
        return;
      }
      nextIndex += direction;
    }

    if (direction === 1 && nextIndex >= fieldOrder.length && afterLastTarget) {
      const extra = afterLastTarget();
      if (extra && isFocusableRxElement(extra)) {
        focusAndSelectElement(extra);
      }
    }
  });
}
