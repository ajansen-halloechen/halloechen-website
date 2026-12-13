<script setup lang="ts">
import { PencilIcon, SparklesIcon, TrashIcon } from '@heroicons/vue/24/outline';
import {
  FlexRender,
  createColumnHelper,
  getCoreRowModel,
  getSortedRowModel,
  getFilteredRowModel,
  useVueTable,
  type SortingState,
  type ColumnFiltersState,
} from '@tanstack/vue-table';
import type { PlannedShift } from '~~/shared/types/planned-shift';
import type {
  ShiftAssignment,
  ShiftAssignmentPair,
  ShiftAssignmentPlanMode,
  ShiftAssignmentPlanResult,
} from '~~/shared/types/shift-assignment';
import type { User } from '~~/shared/types/user';
import { shiftTypeLabels } from '~/utils/shift-type';
import { getUserDisplayName } from '~/utils/user-display';
import {
  formatIsoDate,
  formatTimeRange,
  monthParamFromDate,
  toIsoDateString,
  weekdayLabelFromDate,
} from '~/utils/shift-plan';

const props = defineProps<{
  isAdmin: boolean;
}>();

const selectedMonth = defineModel<Date>('selectedMonth', { required: true });

const { success, error: toastError } = useToast();

const monthParam = computed(() => monthParamFromDate(selectedMonth.value));

const { data: plannedShifts } = await useFetch<PlannedShift[]>(
  '/api/planned-shifts',
  { query: { month: monthParam } },
);

const { data: assignments, refresh: refreshAssignments } = await useFetch<
  ShiftAssignment[]
>('/api/shift-assignments', { query: { month: monthParam } });

const { data: backendUsers } = await useFetch<User[]>('/api/users');

const userMap = computed(
  () => new Map((backendUsers.value ?? []).map((u) => [u.id, u])),
);

type PlanRow = PlannedShift & {
  assignedUserIds: string[];
};

const rows = computed<PlanRow[]>(() => {
  const byShift = new Map<string, string[]>();
  for (const a of assignments.value ?? []) {
    const list = byShift.get(a.plannedShiftId) ?? [];
    list.push(a.userId);
    byShift.set(a.plannedShiftId, list);
  }

  return (plannedShifts.value ?? []).map((shift) => ({
    ...shift,
    assignedUserIds: byShift.get(shift.id) ?? [],
  }));
});

const sorting = ref<SortingState>([{ id: 'date', desc: false }]);
const columnFilters = ref<ColumnFiltersState>([]);
const globalSearch = ref('');

const selectedUsers = ref<string[]>([]);

const uniqueUserIds = computed(() =>
  [...new Set(rows.value.flatMap((r) => r.assignedUserIds))].sort(),
);

watch(
  uniqueUserIds,
  (ids) => {
    selectedUsers.value = [...ids];
  },
  { immediate: true },
);

const userFilterOptions = computed(() =>
  uniqueUserIds.value.map((id) => ({
    value: id,
    label: userMap.value.get(id)
      ? getUserDisplayName(userMap.value.get(id)!)
      : id,
  })),
);

watch(selectedUsers, () => {
  const filters: ColumnFiltersState = [];
  if (selectedUsers.value.length < uniqueUserIds.value.length) {
    filters.push({ id: 'assignees', value: [...selectedUsers.value] });
  }
  columnFilters.value = filters;
});

const planning = ref(false);
const applying = ref(false);
const showAssignModal = ref(false);
const hasPlan = ref(false);
const planMode = ref<ShiftAssignmentPlanMode | null>(null);
const proposedAssignments = ref<ShiftAssignmentPair[]>([]);
const showProfileModal = ref(false);
const profileUser = ref<User>();

const showEditModal = ref(false);
const editingRow = ref<PlanRow>();
const showDeleteModal = ref(false);
const deletingRow = ref<PlanRow>();
const deletingLoading = ref(false);

const hasExistingAssignments = computed(
  () => (assignments.value ?? []).length > 0,
);

const hasOpenSlots = computed(() => {
  const assignedByShift = new Map<string, number>();
  for (const assignment of assignments.value ?? []) {
    assignedByShift.set(
      assignment.plannedShiftId,
      (assignedByShift.get(assignment.plannedShiftId) ?? 0) + 1,
    );
  }
  return (plannedShifts.value ?? []).some(
    (shift) => (assignedByShift.get(shift.id) ?? 0) < shift.numberOfPersons,
  );
});

function openProfileModal(user: User) {
  profileUser.value = user;
  showProfileModal.value = true;
}

function openEditModal(row: PlanRow) {
  if (!props.isAdmin) return;
  editingRow.value = row;
  showEditModal.value = true;
}

function openDeleteModal(row: PlanRow) {
  if (!props.isAdmin || row.assignedUserIds.length === 0) return;
  deletingRow.value = row;
  showDeleteModal.value = true;
}

function assignmentContextLabel(row: PlanRow) {
  return `${formatIsoDate(row.date)} · ${shiftTypeLabels[row.type]} · ${formatTimeRange(row.startTime, row.endTime, row.plusOneDay)}`;
}

async function confirmDeleteAssignments() {
  if (!deletingRow.value) return;
  deletingLoading.value = true;
  try {
    await $fetch(
      `/api/shift-assignments/by-planned-shift/${deletingRow.value.id}`,
      { method: 'DELETE' },
    );
    await refreshAssignments();
    showDeleteModal.value = false;
    deletingRow.value = undefined;
    success('Zuweisungen wurden entfernt.');
  } catch {
    toastError('Ein Fehler ist aufgetreten. Bitte versuche es erneut.');
  } finally {
    deletingLoading.value = false;
  }
}

const columnHelper = createColumnHelper<PlanRow>();

const columns = computed(() => {
  const cols = [
    columnHelper.accessor('date', {
      header: 'Datum',
      cell: (info) => formatIsoDate(info.getValue()),
    }),
    columnHelper.accessor((row) => weekdayLabelFromDate(row.date), {
      id: 'weekday',
      header: 'Tag',
    }),
    columnHelper.accessor('assignedUserIds', {
      id: 'assignees',
      header: 'Zugewiesen',
      filterFn: (row, _columnId, filterValue: string[]) =>
        row.original.assignedUserIds.some((id) => filterValue.includes(id)),
      enableSorting: false,
    }),
    columnHelper.display({
      id: 'time',
      header: 'Zeit',
      cell: (info) =>
        formatTimeRange(
          info.row.original.startTime,
          info.row.original.endTime,
          info.row.original.plusOneDay,
        ),
    }),
    columnHelper.accessor('type', {
      header: 'Typ',
      enableSorting: false,
    }),
    columnHelper.accessor('comment', {
      header: 'Kommentar',
      cell: (info) => info.getValue() || '—',
    }),
    columnHelper.display({
      id: 'fill',
      header: 'Besetzung',
      cell: (info) =>
        `${info.row.original.assignedUserIds.length}/${info.row.original.numberOfPersons}`,
    }),
  ];
  if (props.isAdmin) {
    cols.push(
      columnHelper.display({
        id: 'actions',
        header: 'Aktionen',
      }),
    );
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
    get columnFilters() {
      return columnFilters.value;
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
    const names = r.assignedUserIds
      .map((id) => {
        const u = userMap.value.get(id);
        return u ? getUserDisplayName(u) : id;
      })
      .join(' ');
    return [
      formatIsoDate(r.date),
      weekdayLabelFromDate(r.date),
      formatTimeRange(r.startTime, r.endTime, r.plusOneDay),
      shiftTypeLabels[r.type],
      r.comment ?? '',
      names,
      `${r.assignedUserIds.length}/${r.numberOfPersons}`,
    ].some((v) => v.toLowerCase().includes(search));
  },
  getCoreRowModel: getCoreRowModel(),
  getSortedRowModel: getSortedRowModel(),
  getFilteredRowModel: getFilteredRowModel(),
});

function openAssignModal() {
  if (!props.isAdmin) return;
  proposedAssignments.value = [];
  hasPlan.value = false;
  planMode.value = null;
  showAssignModal.value = true;
}

async function planShifts(mode: ShiftAssignmentPlanMode) {
  if (!props.isAdmin || planning.value) return;

  planning.value = true;
  planMode.value = mode;
  try {
    const result = await $fetch<ShiftAssignmentPlanResult>(
      '/api/shift-assignments/plan',
      {
        method: 'POST',
        query: { month: monthParam.value, mode },
      },
    );
    proposedAssignments.value = result.assignments;
    hasPlan.value = true;
  } catch (err: unknown) {
    const statusMessage =
      err &&
      typeof err === 'object' &&
      'data' in err &&
      err.data &&
      typeof err.data === 'object' &&
      'statusMessage' in err.data &&
      typeof err.data.statusMessage === 'string'
        ? err.data.statusMessage
        : null;
    toastError(
      statusMessage ??
        'Schichten konnten nicht zugeordnet werden. Bitte versuche es erneut.',
    );
  } finally {
    planning.value = false;
  }
}

async function applyAssignments() {
  if (!props.isAdmin || applying.value || !hasPlan.value) return;

  applying.value = true;
  try {
    await $fetch('/api/shift-assignments', {
      method: 'PUT',
      body: {
        month: monthParam.value,
        assignments: proposedAssignments.value,
      },
    });
    await refreshAssignments();
    showAssignModal.value = false;
    proposedAssignments.value = [];
    hasPlan.value = false;
    success(
      planMode.value === 'fill'
        ? 'Offene Schichten wurden aufgefüllt.'
        : 'Schichtplan wurde übernommen.',
    );
    planMode.value = null;
  } catch {
    toastError('Ein Fehler ist aufgetreten. Bitte versuche es erneut.');
  } finally {
    applying.value = false;
  }
}
</script>

<template>
  <UiDataTable
    v-model:global-search="globalSearch"
    :table="table"
    :show-search="true"
    :row-group-key="(row) => toIsoDateString(row.date)"
  >
    <template #toolbar>
      <CalendarHeader v-model="selectedMonth" allow-past-months />
    </template>

    <template v-if="isAdmin" #actions>
      <UiIconButton
        variant="solid"
        tooltip="Schichten zuweisen"
        :disabled="!(plannedShifts ?? []).length"
        @click="openAssignModal"
      >
        <SparklesIcon class="size-6" />
      </UiIconButton>
    </template>

    <template #column-filter="{ column }">
      <UiFilterPopover
        v-if="column.id === 'assignees'"
        v-model="selectedUsers"
        :options="userFilterOptions"
        aria-label="Nach zugewiesener Person filtern"
      />
    </template>

    <template #cell="{ cell, row }">
      <template v-if="cell.column.id === 'actions'">
        <div class="flex gap-1">
          <UiIconButton
            tooltip="Zuweisung bearbeiten"
            @click="openEditModal(row.original)"
          >
            <PencilIcon class="size-4" />
          </UiIconButton>
          <UiIconButton
            color="error"
            tooltip="Zuweisungen entfernen"
            :disabled="row.original.assignedUserIds.length === 0"
            @click="openDeleteModal(row.original)"
          >
            <TrashIcon class="size-4" />
          </UiIconButton>
        </div>
      </template>
      <template v-else-if="cell.column.id === 'assignees'">
        <ShiftAssigneesList
          :user-ids="row.original.assignedUserIds"
          :user-map="userMap"
          @profile="openProfileModal"
        />
      </template>
      <template v-else-if="cell.column.id === 'type'">
        <ShiftTypeBadge :type="row.original.type" />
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

  <ShiftPlanAssignModal
    v-model:open="showAssignModal"
    :planned-shifts="plannedShifts ?? []"
    :assignments="proposedAssignments"
    :existing-assignments="assignments ?? []"
    :user-map="userMap"
    :planning="planning"
    :applying="applying"
    :has-plan="hasPlan"
    :has-existing-assignments="hasExistingAssignments"
    :has-open-slots="hasOpenSlots"
    :plan-mode="planMode"
    @plan="planShifts"
    @confirm="applyAssignments"
    @profile="openProfileModal"
  />

  <ShiftAssignmentEditModal
    v-if="editingRow"
    :key="editingRow.id"
    v-model:open="showEditModal"
    :planned-shift-id="editingRow.id"
    :month="monthParam"
    :initial-user-ids="editingRow.assignedUserIds"
    :number-of-persons="editingRow.numberOfPersons"
    :users="backendUsers ?? []"
    :title-context="assignmentContextLabel(editingRow)"
    @success="refreshAssignments"
  />

  <UiConfirmDeleteModal
    v-model:open="showDeleteModal"
    title="Zuweisungen entfernen"
    :description="`Alle Zuweisungen für die Schicht am ${deletingRow ? formatIsoDate(deletingRow.date) : ''} (${deletingRow ? shiftTypeLabels[deletingRow.type] : ''}) wirklich entfernen? Die Schicht selbst bleibt erhalten.`"
    :loading="deletingLoading"
    @confirm="confirmDeleteAssignments"
  />

  <UserProfileModal v-model:open="showProfileModal" :user="profileUser" />
</template>
