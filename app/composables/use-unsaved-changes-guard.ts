import { useEventListener } from '@vueuse/core';
import type { MaybeRefOrGetter } from 'vue';

export const UNSAVED_AVAILABILITY_MESSAGE =
  'Du hast ungespeicherte Verfügbarkeiten. Seite wirklich verlassen?';

export function confirmDiscardUnsavedChanges(
  message = UNSAVED_AVAILABILITY_MESSAGE,
): boolean {
  return window.confirm(message);
}

/** SPA leave confirm + native beforeunload; flags avoid double prompts on tab close. */
export function useUnsavedChangesGuard(
  hasUnsavedChanges: MaybeRefOrGetter<boolean>,
) {
  let nativeUnloadArmed = false;
  let allowUnload = false;

  onBeforeRouteLeave(() => {
    if (!toValue(hasUnsavedChanges) || nativeUnloadArmed || allowUnload) {
      return true;
    }

    const ok = confirmDiscardUnsavedChanges();
    if (ok) allowUnload = true;
    return ok;
  });

  useEventListener(window, 'beforeunload', (event) => {
    if (allowUnload || !toValue(hasUnsavedChanges)) return;

    nativeUnloadArmed = true;
    event.preventDefault();
    event.returnValue = '';
  });

  useEventListener(window, 'focus', () => {
    nativeUnloadArmed = false;
  });
}
