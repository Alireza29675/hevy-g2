const HEVY_BASE = 'https://api.hevyapp.com';

export type HevySet = {
  index: number;
  type: 'normal' | 'warmup' | 'dropset' | 'failure' | string;
  weight_kg: number | null;
  reps: number | null;
  distance_meters: number | null;
  duration_seconds: number | null;
  custom_metric: number | null;
};

export type HevyRoutineExercise = {
  index: number;
  title: string;
  notes: string | null;
  exercise_template_id: string;
  superset_id: number | null;
  rest_seconds: number;
  sets: HevySet[];
};

export type HevyRoutine = {
  id: string;
  title: string;
  folder_id: number | null;
  updated_at: string;
  created_at: string;
  exercises: HevyRoutineExercise[];
};

export type HevyFolder = {
  id: number;
  index: number;
  title: string;
  updated_at: string;
  created_at: string;
};

export type HevyHistoryEntry = {
  workout_id: string;
  workout_title: string;
  workout_start_time: string;
  workout_end_time: string;
  exercise_template_id: string;
  weight_kg: number | null;
  reps: number | null;
  distance_meters: number | null;
  duration_seconds: number | null;
  rpe: number | null;
  custom_metric: number | null;
  set_type: string;
};

type RoutineListResponse = { page: number; page_count: number; routines: HevyRoutine[] };
type FolderListResponse = { page: number; page_count: number; routine_folders: HevyFolder[] };
type HistoryResponse = { exercise_history: HevyHistoryEntry[] };

export class HevyError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

async function hevyGet<T>(apiKey: string, path: string): Promise<T> {
  const res = await fetch(`${HEVY_BASE}${path}`, {
    headers: { 'api-key': apiKey, Accept: 'application/json' },
  });
  if (!res.ok) {
    const body = await res.text().catch(() => '');
    throw new HevyError(res.status, `Hevy ${res.status}: ${body || res.statusText}`);
  }
  return (await res.json()) as T;
}

export async function fetchAllRoutines(apiKey: string): Promise<HevyRoutine[]> {
  const all: HevyRoutine[] = [];
  let page = 1;
  while (true) {
    const data = await hevyGet<RoutineListResponse>(
      apiKey,
      `/v1/routines?page=${page}&pageSize=10`,
    );
    for (const r of data.routines) {
      r.exercises = r.exercises.map(normalizeExercise);
      all.push(r);
    }
    if (page >= data.page_count) break;
    page++;
  }
  return all;
}

export async function fetchAllFolders(apiKey: string): Promise<HevyFolder[]> {
  const all: HevyFolder[] = [];
  let page = 1;
  while (true) {
    const data = await hevyGet<FolderListResponse>(
      apiKey,
      `/v1/routine_folders?page=${page}&pageSize=10`,
    );
    all.push(...data.routine_folders);
    if (page >= data.page_count) break;
    page++;
  }
  return all;
}

export async function fetchExerciseHistory(
  apiKey: string,
  exerciseTemplateId: string,
): Promise<HevyHistoryEntry[]> {
  try {
    const data = await hevyGet<HistoryResponse>(
      apiKey,
      `/v1/exercise_history/${encodeURIComponent(exerciseTemplateId)}?page=1&pageSize=30`,
    );
    return data.exercise_history ?? [];
  } catch {
    return [];
  }
}

function normalizeExercise(ex: HevyRoutineExercise & { supersets_id?: number | null }): HevyRoutineExercise {
  const supersetId = ex.superset_id !== undefined ? ex.superset_id : (ex.supersets_id ?? null);
  return { ...ex, superset_id: supersetId };
}

export async function verifyApiKey(apiKey: string): Promise<boolean> {
  try {
    await hevyGet(apiKey, '/v1/routines?page=1&pageSize=1');
    return true;
  } catch {
    return false;
  }
}

export type PreviousSessionSet = {
  weight_kg: number | null;
  reps: number | null;
  distance_meters: number | null;
  duration_seconds: number | null;
  workout_title: string;
  workout_start_time: string;
};

export function buildPreviousSessionBySet(
  history: HevyHistoryEntry[],
): Map<number, PreviousSessionSet> {
  const out = new Map<number, PreviousSessionSet>();
  if (history.length === 0) return out;

  const byWorkout = new Map<string, HevyHistoryEntry[]>();
  for (const entry of history) {
    const arr = byWorkout.get(entry.workout_id) ?? [];
    arr.push(entry);
    byWorkout.set(entry.workout_id, arr);
  }

  let latestId: string | null = null;
  let latestTime = -Infinity;
  for (const [id, entries] of byWorkout) {
    const t = new Date(entries[0].workout_start_time).getTime();
    if (t > latestTime) {
      latestTime = t;
      latestId = id;
    }
  }
  if (!latestId) return out;

  const latest = byWorkout.get(latestId)!;
  latest.forEach((entry, idx) => {
    out.set(idx, {
      weight_kg: entry.weight_kg,
      reps: entry.reps,
      distance_meters: entry.distance_meters,
      duration_seconds: entry.duration_seconds,
      workout_title: entry.workout_title,
      workout_start_time: entry.workout_start_time,
    });
  });

  return out;
}
