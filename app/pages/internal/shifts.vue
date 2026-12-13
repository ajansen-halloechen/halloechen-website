<script setup lang="ts">
import { UserRole } from '~~/shared/types/user';
import { confirmDiscardUnsavedChanges } from '~/composables/use-unsaved-changes-guard';

definePageMeta({ layout: 'internal', middleware: ['auth'] });

const { user: currentUser } = useUserSession();

const isAdmin = computed(() => currentUser.value?.role === UserRole.admin);

const today = new Date();
const selectedMonth = ref(new Date(today.getFullYear(), today.getMonth(), 1));
const activeTab = ref('plan');
const availabilityHasUnsavedChanges = ref(false);
const availabilityTab = ref<{ discardChanges: () => void } | null>(null);

/** Ignore tab updates briefly after window.confirm (click/focus fall-through). */
let ignoreTabChangesUntil = 0;

function onTabChange(next: string | undefined) {
  if (!next || next === activeTab.value) return;
  if (Date.now() < ignoreTabChangesUntil) return;

  if (
    activeTab.value === 'availability' &&
    next !== 'availability' &&
    availabilityHasUnsavedChanges.value
  ) {
    const ok = confirmDiscardUnsavedChanges();
    ignoreTabChangesUntil = Date.now() + 300;
    if (!ok) return;
    availabilityTab.value?.discardChanges();
  }

  activeTab.value = next;
}

const tabs = [
  { value: 'plan', label: 'Plan' },
  { value: 'availability', label: 'Verfügbarkeit' },
  { value: 'bedarf', label: 'Bedarf' },
];
</script>

<template>
  <UiPage heading="Schichten" size="xl">
    <div class="flex flex-col gap-6">
      <UiTabs
        :model-value="activeTab"
        :tabs="tabs"
        @update:model-value="onTabChange"
      >
        <template #plan>
          <ShiftPlanTab
            v-model:selected-month="selectedMonth"
            :is-admin="isAdmin"
          />
        </template>
        <template #availability>
          <ShiftAvailabilityTab
            ref="availabilityTab"
            v-model:selected-month="selectedMonth"
            v-model:has-unsaved-changes="availabilityHasUnsavedChanges"
            :is-admin="isAdmin"
          />
        </template>
        <template #bedarf>
          <ShiftDemandTab
            v-model:selected-month="selectedMonth"
            :is-admin="isAdmin"
          />
        </template>
      </UiTabs>
    </div>
  </UiPage>
</template>
