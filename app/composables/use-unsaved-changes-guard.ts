import type { MaybeRefOrGetter } from 'vue';

export const UNSAVED_AVAILABILITY_MESSAGE =
  'Du hast ungespeicherte Verfügbarkeiten. Seite wirklich verlassen?';

export function confirmDiscardUnsavedChanges(
  message = UNSAVED_AVAILABILITY_MESSAGE,
): boolean {
  return window.confirm(message);
}

export function useUnsavedChangesGuard(
  hasUnsavedChanges: MaybeRefOrGetter<boolean>,
) {
  onBeforeRouteLeave(() => {
    if (!toValue(hasUnsavedChanges)) return true;
    return confirmDiscardUnsavedChanges();
  });

  function onBeforeUnload(event: BeforeUnloadEvent) {
    if (!toValue(hasUnsavedChanges)) return;
    event.preventDefault();
    event.returnValue = '';
  }

  onMounted(() => {
    window.addEventListener('beforeunload', onBeforeUnload);
  });

  onUnmounted(() => {
    window.removeEventListener('beforeunload', onBeforeUnload);
  });

  return { confirmDiscardUnsavedChanges };
}
