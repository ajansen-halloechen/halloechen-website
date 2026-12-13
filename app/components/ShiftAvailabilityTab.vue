<script setup lang="ts">
import {
  FlexRender,
  createColumnHelper,
  getCoreRowModel,
  getSortedRowModel,
  getFilteredRowModel,
  useVueTable,
  type SortingState,
} from '@tanstack/vue-table';
import {
  Cog6ToothIcon,
  EyeIcon,
  InformationCircleIcon,
  XMarkIcon,
} from '@heroicons/vue/24/outline';
import { useLocalStorage } from '@vueuse/core';
import type { PlannedShift } from '~~/shared/types/planned-shift';
import type {
  AvailabilityStatus,
  ResolvedShiftAvailability,
} from '~~/shared/types/shift-availability';
import type { ResolvedShiftUserPreference } from '~~/shared/types/shift-user-preference';
import type { ShiftType } from '~~/shared/types/shift-type';
import type { User } from '~~/shared/types/user';
import { shiftTypeLabels } from '~/utils/shift-type';
import { createUserAvatarColumn } from '~/utils/user-table-columns';
import { getUserDisplayName } from '~/utils/user-display';
import {
  formatIsoDate,
  formatTimeRange,
  monthParamFromDate,
  toIsoDateString,
  weekdayLabelFromDate,
} from '~/utils/shift-plan';

const selectedMonth = defineModel<Date>('selectedMonth', { required: true });
const hasUnsavedChanges = defineModel<boolean>('hasUnsavedChanges', {
  default: false,
});

const props = defineProps<{
  isAdmin: boolean;
}>();

const { user: currentUser } = useUserSession();
const { error: toastError } = useToast();

const saveHintDismissed = useLocalStorage(
  'shift-availability-save-hint-v1',
  false,
);

function dismissSaveHint() {
  saveHintDismissed.value = true;
}

const showAllUsers = ref(false);
const showSettings = ref(false);
const showProfileModal = ref(false);
const profileUser = ref<User>();
const savingPreferences = ref(false);
const savingAvailabilities = ref(false);

type PreferencesSnapshot = {
  maxBarShiftsPerMonth: string;
  maxBarSupportShiftsPerMonth: string;
  maxCleaningShiftsPerMonth: string;
  shiftsOnConsecutiveDays: boolean;
  shiftsInConsecutiveWeeks: boolean;
};

function openProfileModal(user: User) {
  profileUser.value = user;
  showProfileModal.value = true;
}

const monthParam = computed(() => monthParamFromDate(selectedMonth.value));

const availabilityQuery = computed(() => ({
  month: monthParam.value,
  ...(props.isAdmin && showAllUsers.value ? { allUsers: 'true' } : {}),
}));

const { data: plannedShifts } = await useFetch<PlannedShift[]>(
  '/api/planned-shifts',
  { query: { month: monthParam } },
);

const { data: availabilities, refresh: refreshAvailabilities } = await useFetch<
  ResolvedShiftAvailability[]
>('/api/shift-availabilities', { query: availabilityQuery });

const { data: preferences, refresh: refreshPreferences } =
  await useFetch<ResolvedShiftUserPreference>('/api/shift-user-preferences');

const { data: backendUsers } = await useFetch<User[]>('/api/users');

const maxBarShiftsPerMonth = ref('2');
const maxBarSupportShiftsPerMonth = ref('1');
const maxCleaningShiftsPerMonth = ref('1');
const shiftsOnConsecutiveDays = ref(false);
const shiftsInConsecutiveWeeks = ref(false);
const preferencesSnapshot = ref<PreferencesSnapshot | null>(null);

function applyPreferencesSnapshot(snapshot: PreferencesSnapshot) {
  maxBarShiftsPerMonth.value = snapshot.maxBarShiftsPerMonth;
  maxBarSupportShiftsPerMonth.value = snapshot.maxBarSupportShiftsPerMonth;
  maxCleaningShiftsPerMonth.value = snapshot.maxCleaningShiftsPerMonth;
  shiftsOnConsecutiveDays.value = snapshot.shiftsOnConsecutiveDays;
  shiftsInConsecutiveWeeks.value = snapshot.shiftsInConsecutiveWeeks;
  preferencesSnapshot.value = { ...snapshot };
}

function preferencesFromServer(
  prefs: ResolvedShiftUserPreference,
): PreferencesSnapshot {
  return {
    maxBarShiftsPerMonth: String(prefs.maxBarShiftsPerMonth),
    maxBarSupportShiftsPerMonth: String(prefs.maxBarSupportShiftsPerMonth),
    maxCleaningShiftsPerMonth: String(prefs.maxCleaningShiftsPerMonth),
    shiftsOnConsecutiveDays: prefs.shiftsOnConsecutiveDays,
    shiftsInConsecutiveWeeks: prefs.shiftsInConsecutiveWeeks,
  };
}

watch(
  preferences,
  (prefs) => {
    if (!prefs) return;
    applyPreferencesSnapshot(preferencesFromServer(prefs));
  },
  { immediate: true },
);

watch(showSettings, (isOpen) => {
  if (!isOpen && preferences.value) {
    applyPreferencesSnapshot(preferencesFromServer(preferences.value));
  }
});

const preferencesDirty = computed(() => {
  const snapshot = preferencesSnapshot.value;
  if (!snapshot) return false;
  return (
    maxBarShiftsPerMonth.value !== snapshot.maxBarShiftsPerMonth ||
    maxBarSupportShiftsPerMonth.value !== snapshot.maxBarSupportShiftsPerMonth ||
    maxCleaningShiftsPerMonth.value !== snapshot.maxCleaningShiftsPerMonth ||
    shiftsOnConsecutiveDays.value !== snapshot.shiftsOnConsecutiveDays ||
    shiftsInConsecutiveWeeks.value !== snapshot.shiftsInConsecutiveWeeks
  );
});

function parseNonNegativeInt(value: string): number | null {
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < 0) return null;
  return parsed;
}

function cancelPreferences() {
  if (preferences.value) {
    applyPreferencesSnapshot(preferencesFromServer(preferences.value));
  }
  showSettings.value = false;
}

async function savePreferences() {
  const maxBar = parseNonNegativeInt(maxBarShiftsPerMonth.value);
  const maxBarSupport = parseNonNegativeInt(maxBarSupportShiftsPerMonth.value);
  const maxCleaning = parseNonNegativeInt(maxCleaningShiftsPerMonth.value);
  if (maxBar === null || maxBarSupport === null || maxCleaning === null) return;

  savingPreferences.value = true;
  try {
    await $fetch('/api/shift-user-preferences', {
      method: 'PUT',
      body: {
        maxBarShiftsPerMonth: maxBar,
        maxBarSupportShiftsPerMonth: maxBarSupport,
        maxCleaningShiftsPerMonth: maxCleaning,
        shiftsOnConsecutiveDays: shiftsOnConsecutiveDays.value,
        shiftsInConsecutiveWeeks: shiftsInConsecutiveWeeks.value,
      },
    });
    await refreshPreferences();
    showSettings.value = false;
  } finally {
    savingPreferences.value = false;
  }
}

const userMap = computed(
  () => new Map((backendUsers.value ?? []).map((u) => [u.id, u])),
);

const statusOptions = [
  { value: 'available', label: 'Verfügbar' },
  { value: 'preference', label: 'Präferenz' },
  { value: 'unavailable', label: 'Nicht verfügbar' },
];

type AvailabilityRow = {
  id: string;
  plannedShiftId: string;
  userId: string;
  date: Date | string;
  type: ShiftType | null;
  comment: string | null;
  startTime: string;
  endTime: string;
  plusOneDay: boolean;
  status: AvailabilityStatus;
};

const pendingStatuses = ref<Record<string, AvailabilityStatus>>({});

const rows = computed<AvailabilityRow[]>(() => {
  const shiftById = new Map(
    (plannedShifts.value ?? []).map((shift) => [shift.id, shift]),
  );

  return (availabilities.value ?? []).map((availability) => {
    const shift = shiftById.get(availability.plannedShiftId);
    const pending =
      availability.userId === currentUser.value?.id
        ? pendingStatuses.value[availability.plannedShiftId]
        : undefined;
    return {
      id: `${availability.userId}-${availability.plannedShiftId}`,
      plannedShiftId: availability.plannedShiftId,
      userId: availability.userId,
      date: shift?.date ?? '',
      type: shift?.type ?? null,
      comment: shift?.comment ?? null,
      startTime: shift?.startTime ?? '',
      endTime: shift?.endTime ?? '',
      plusOneDay: shift?.plusOneDay ?? false,
      status: pending ?? availability.status,
    };
  });
});

const availabilitiesDirty = computed(
  () => Object.keys(pendingStatuses.value).length > 0,
);

watch(
  availabilitiesDirty,
  (dirty) => {
    hasUnsavedChanges.value = dirty;
  },
  { immediate: true },
);

useUnsavedChangesGuard(availabilitiesDirty);

function discardChanges() {
  pendingStatuses.value = {};
}

/** Confirm if dirty, then clear pending. Returns false when the user cancels. */
function confirmDiscardPending(): boolean {
  if (!availabilitiesDirty.value) return true;
  if (!confirmDiscardUnsavedChanges()) return false;
  discardChanges();
  return true;
}

const displayMonth = computed({
  get: () => selectedMonth.value,
  set: (next) => {
    if (next.getTime() === selectedMonth.value.getTime()) return;
    if (!confirmDiscardPending()) return;
    selectedMonth.value = next;
  },
});

function toggleShowAllUsers() {
  if (!confirmDiscardPending()) return;
  showAllUsers.value = !showAllUsers.value;
}

const sorting = ref<SortingState>([{ id: 'date', desc: false }]);
const globalSearch = ref('');

const columnHelper = createColumnHelper<AvailabilityRow>();
const avatarColumn = createUserAvatarColumn(columnHelper);

const columns = computed(() => {
  const cols = [
    columnHelper.accessor('date', {
      header: 'Datum',
      cell: (info) => (info.getValue() ? formatIsoDate(info.getValue()) : '—'),
    }),
    columnHelper.accessor(
      (row) => (row.date ? weekdayLabelFromDate(row.date) : ''),
      {
        id: 'weekday',
        header: 'Tag',
        cell: (info) => info.getValue() || '—',
      },
    ),
    columnHelper.display({
      id: 'status',
      header: 'Verfügbarkeit',
    }),
    columnHelper.display({
      id: 'time',
      header: 'Zeit',
      cell: (info) =>
        info.row.original.startTime
          ? formatTimeRange(
              info.row.original.startTime,
              info.row.original.endTime,
              info.row.original.plusOneDay,
            )
          : '—',
    }),
    columnHelper.accessor('type', {
      header: 'Typ',
      enableSorting: false,
    }),
    columnHelper.accessor('comment', {
      header: 'Kommentar',
      cell: (info) => info.getValue() || '—',
    }),
  ];

  if (props.isAdmin && showAllUsers.value) {
    return [
      avatarColumn,
      columnHelper.accessor('userId', {
        header: 'Genoss*in',
        cell: (info) => {
          const user = userMap.value.get(info.getValue());
          return user ? getUserDisplayName(user) : info.getValue();
        },
      }),
      ...cols,
    ];
  }

  return cols;
});

const table = useVueTable({
  get data() {
    return rows.value;
  },
  get columns() {
    return columns.value;
  },
  state: {
    get sorting() {
      return sorting.value;
    },
    get globalFilter() {
      return globalSearch.value;
    },
  },
  onSortingChange: (updater) => {
    sorting.value =
      typeof updater === 'function' ? updater(sorting.value) : updater;
  },
  globalFilterFn: (row, _columnId, filterValue: string) => {
    const search = filterValue.toLowerCase();
    const r = row.original;
    const user = userMap.value.get(r.userId);
    return [
      r.date ? formatIsoDate(r.date) : '',
      r.date ? weekdayLabelFromDate(r.date) : '',
      r.startTime ? formatTimeRange(r.startTime, r.endTime, r.plusOneDay) : '',
      r.type ? shiftTypeLabels[r.type] : '',
      r.comment ?? '',
      user ? getUserDisplayName(user) : '',
      r.status,
    ].some((v) => v.toLowerCase().includes(search));
  },
  getCoreRowModel: getCoreRowModel(),
  getSortedRowModel: getSortedRowModel(),
  getFilteredRowModel: getFilteredRowModel(),
});

function canEditRow(row: AvailabilityRow) {
  return row.userId === currentUser.value?.id;
}

function setStatus(row: AvailabilityRow, status: string | undefined) {
  if (!status || !canEditRow(row)) return;

  const original = (availabilities.value ?? []).find(
    (availability) =>
      availability.plannedShiftId === row.plannedShiftId &&
      availability.userId === row.userId,
  );
  const next = { ...pendingStatuses.value };

  if (original && original.status === status) {
    delete next[row.plannedShiftId];
  } else {
    next[row.plannedShiftId] = status as AvailabilityStatus;
  }

  pendingStatuses.value = next;
}

async function saveAvailabilities() {
  const entries = Object.entries(pendingStatuses.value);
  if (entries.length === 0) return;

  savingAvailabilities.value = true;
  try {
    const results = await Promise.allSettled(
      entries.map(([plannedShiftId, status]) =>
        $fetch('/api/shift-availabilities', {
          method: 'PUT',
          body: { plannedShiftId, status },
        }).then(() => plannedShiftId),
      ),
    );

    const succeededIds = new Set(
      results.flatMap((result) =>
        result.status === 'fulfilled' ? [result.value] : [],
      ),
    );
    const failedCount = results.length - succeededIds.size;

    if (succeededIds.size > 0) {
      try {
        // Refresh while pending still overlays intended values, then drop
        // only the rows that actually persisted.
        await refreshAvailabilities();
        const remaining = { ...pendingStatuses.value };
        for (const plannedShiftId of succeededIds) {
          delete remaining[plannedShiftId];
        }
        pendingStatuses.value = remaining;
        if (failedCount === 0) dismissSaveHint();
      } catch {
        toastError(
          'Speichern war erfolgreich, die Anzeige konnte aber nicht aktualisiert werden.',
        );
        return;
      }
    }

    if (failedCount > 0) {
      toastError(
        failedCount === results.length
          ? 'Verfügbarkeiten konnten nicht gespeichert werden.'
          : 'Einige Verfügbarkeiten konnten nicht gespeichert werden.',
      );
    }
  } finally {
    savingAvailabilities.value = false;
  }
}
</script>

<template>
  <div class="flex flex-col gap-3">
    <div
      v-if="!saveHintDismissed"
      class="flex items-start gap-3 rounded-md border border-error/40 bg-error px-4 py-3 text-sm font-medium text-on-error"
      role="status"
    >
      <InformationCircleIcon class="mt-0.5 size-5 shrink-0" />
      <p class="flex-1">
        Achtung neu: Änderungen an Verfügbarkeiten und Einstellungen werden erst nach
        Speichern übernommen.
      </p>
      <UiIconButton
        variant="nohover"
        tooltip="Hinweis schließen"
        aria-label="Hinweis schließen"
        class="text-on-error"
        @click="dismissSaveHint"
      >
        <XMarkIcon class="size-5" />
      </UiIconButton>
    </div>

    <UiDataTable
      v-model:global-search="globalSearch"
      :table="table"
      :show-search="true"
      :row-group-key="(row) => toIsoDateString(row.date)"
    >
      <template #actions>
        <div class="flex items-center gap-2">
          <UiIconButton
            v-if="isAdmin"
            :variant="showAllUsers ? 'solid' : 'plain'"
            :tooltip="
              showAllUsers
                ? 'Nur eigene Verfügbarkeiten anzeigen'
                : 'Verfügbarkeiten aller Genoss*innen anzeigen'
            "
            @click="toggleShowAllUsers"
          >
            <EyeIcon class="size-6" />
          </UiIconButton>

          <UiModal v-model:open="showSettings" title="Einstellungen">
            <template #trigger>
              <UiIconButton variant="solid" tooltip="Einstellungen">
                <Cog6ToothIcon class="size-6" />
              </UiIconButton>
            </template>
            <div class="flex flex-col gap-4">
              <fieldset
                :disabled="savingPreferences"
                class="flex flex-col gap-4 border-0 p-0"
              >
                <UiInputField
                  id="pref-max-bar-shifts"
                  v-model="maxBarShiftsPerMonth"
                  label="Max. Barschichten im Monat"
                  type="number"
                />
                <UiInputField
                  id="pref-max-bar-support-shifts"
                  v-model="maxBarSupportShiftsPerMonth"
                  label="Max. Springer*innenschichten im Monat"
                  type="number"
                />
                <UiInputField
                  id="pref-max-cleaning-shifts"
                  v-model="maxCleaningShiftsPerMonth"
                  label="Max. Putzschichten im Monat"
                  type="number"
                />
                <UiCheckbox
                  id="pref-consecutive-days"
                  v-model="shiftsOnConsecutiveDays"
                  label="Schichten an aufeinanderfolgenden Tagen"
                  :disabled="savingPreferences"
                />
                <UiCheckbox
                  id="pref-consecutive-weeks"
                  v-model="shiftsInConsecutiveWeeks"
                  label="Schichten in aufeinanderfolgenden Wochen"
                  :disabled="savingPreferences"
                />
              </fieldset>
            </div>
            <template #footer>
              <div class="flex justify-end gap-2">
                <UiButton
                  type="button"
                  variant="outlined"
                  :disabled="savingPreferences"
                  @click="cancelPreferences"
                >
                  Abbrechen
                </UiButton>
                <UiButton
                  type="button"
                  :disabled="!preferencesDirty || savingPreferences"
                  @click="savePreferences"
                >
                  {{ savingPreferences ? 'Speichern…' : 'Speichern' }}
                </UiButton>
              </div>
            </template>
          </UiModal>
        </div>
      </template>

      <template #toolbar>
        <CalendarHeader v-model="displayMonth" allow-past-months />
      </template>

      <template #cell="{ cell, row }">
        <template v-if="cell.column.id === 'avatar'">
          <UserCell
            part="avatar"
            :user="userMap.get(row.original.userId)"
            @profile="openProfileModal"
          />
        </template>
        <template v-else-if="cell.column.id === 'type'">
          <ShiftTypeBadge v-if="row.original.type" :type="row.original.type" />
          <template v-else>—</template>
        </template>
        <template v-else-if="cell.column.id === 'status'">
          <UiRadioGroup
            :model-value="row.original.status"
            :name="`avail-${row.original.id}`"
            :options="statusOptions"
            :disabled="!canEditRow(row.original) || savingAvailabilities"
            @update:model-value="setStatus(row.original, $event)"
          />
        </template>
        <template v-else>
          <FlexRender
            :render="cell.column.columnDef.cell"
            :props="cell.getContext()"
          />
        </template>
      </template>
      <template #empty>Keine Schichten in diesem Monat.</template>
    </UiDataTable>

    <div class="flex justify-end gap-2">
      <UiButton
        type="button"
        variant="outlined"
        :disabled="!availabilitiesDirty || savingAvailabilities"
        @click="discardChanges"
      >
        Abbrechen
      </UiButton>
      <UiButton
        type="button"
        :disabled="!availabilitiesDirty || savingAvailabilities"
        @click="saveAvailabilities"
      >
        {{ savingAvailabilities ? 'Speichern…' : 'Speichern' }}
      </UiButton>
    </div>

    <UserProfileModal v-model:open="showProfileModal" :user="profileUser" />
  </div>
</template>
