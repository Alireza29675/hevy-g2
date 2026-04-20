import type { HevyRoutine, HevyRoutineExercise, HevySet } from './hevy';

export type Track = {
  exerciseIndex: number;
  setIndex: number;
  supersetId: number | null;
  supersetPosition: number | null;
  supersetSize: number | null;
  supersetRound: number | null;
  supersetTotalRounds: number | null;
};

export type SessionState = {
  routineId: string;
  routineTitle: string;
  exercises: HevyRoutineExercise[];
  tracks: Track[];
  trackIndex: number;
  done: boolean;
  trackStartedAt: number;
};

export function expandRoutineToTracks(routine: HevyRoutine): Track[] {
  const tracks: Track[] = [];
  const visited = new Set<number>();

  for (let i = 0; i < routine.exercises.length; i++) {
    if (visited.has(i)) continue;
    const ex = routine.exercises[i];

    if (ex.superset_id === null || ex.superset_id === undefined) {
      visited.add(i);
      for (let s = 0; s < ex.sets.length; s++) {
        tracks.push({
          exerciseIndex: i,
          setIndex: s,
          supersetId: null,
          supersetPosition: null,
          supersetSize: null,
          supersetRound: null,
          supersetTotalRounds: null,
        });
      }
      continue;
    }

    const groupId = ex.superset_id;
    const groupIndices: number[] = [];
    for (let j = i; j < routine.exercises.length; j++) {
      if (routine.exercises[j].superset_id === groupId) {
        groupIndices.push(j);
        visited.add(j);
      }
    }

    const maxSets = Math.max(...groupIndices.map((idx) => routine.exercises[idx].sets.length));
    for (let round = 0; round < maxSets; round++) {
      for (let pos = 0; pos < groupIndices.length; pos++) {
        const exIdx = groupIndices[pos];
        const exSets = routine.exercises[exIdx].sets;
        if (round >= exSets.length) continue;
        tracks.push({
          exerciseIndex: exIdx,
          setIndex: round,
          supersetId: groupId,
          supersetPosition: pos,
          supersetSize: groupIndices.length,
          supersetRound: round,
          supersetTotalRounds: maxSets,
        });
      }
    }
  }

  return tracks;
}

export function createSession(routine: HevyRoutine): SessionState {
  return {
    routineId: routine.id,
    routineTitle: routine.title,
    exercises: routine.exercises,
    tracks: expandRoutineToTracks(routine),
    trackIndex: 0,
    done: routine.exercises.length === 0 || expandRoutineToTracks(routine).length === 0,
    trackStartedAt: Date.now(),
  };
}

export function currentTrack(s: SessionState): Track | null {
  if (s.done) return null;
  return s.tracks[s.trackIndex] ?? null;
}

export function currentExercise(s: SessionState): HevyRoutineExercise | null {
  const t = currentTrack(s);
  return t ? s.exercises[t.exerciseIndex] : null;
}

export function currentSet(s: SessionState): HevySet | null {
  const t = currentTrack(s);
  if (!t) return null;
  return s.exercises[t.exerciseIndex].sets[t.setIndex] ?? null;
}

export function nextTrack(s: SessionState): Track | null {
  if (s.done) return null;
  const next = s.trackIndex + 1;
  return s.tracks[next] ?? null;
}

export function nextExerciseTitle(s: SessionState): string | null {
  const t = nextTrack(s);
  if (!t) return null;
  return s.exercises[t.exerciseIndex].title;
}

export function totalSetsForExercise(s: SessionState, exerciseIndex: number): number {
  return s.exercises[exerciseIndex]?.sets.length ?? 0;
}

export function advance(s: SessionState): SessionState {
  if (s.done) return s;
  const next = s.trackIndex + 1;
  if (next >= s.tracks.length) {
    return { ...s, trackIndex: s.tracks.length, done: true, trackStartedAt: Date.now() };
  }
  return { ...s, trackIndex: next, trackStartedAt: Date.now() };
}

export function goBack(s: SessionState): SessionState {
  if (s.done && s.tracks.length > 0) {
    return { ...s, trackIndex: s.tracks.length - 1, done: false, trackStartedAt: Date.now() };
  }
  if (s.trackIndex > 0) {
    return { ...s, trackIndex: s.trackIndex - 1, trackStartedAt: Date.now() };
  }
  return s;
}

export function totalExerciseSetsLabel(s: SessionState): { setNo: number; total: number } {
  const t = currentTrack(s);
  if (!t) return { setNo: 0, total: 0 };
  return { setNo: t.setIndex + 1, total: totalSetsForExercise(s, t.exerciseIndex) };
}

export function isTimerBased(set: HevySet | null): boolean {
  if (!set) return false;
  return (set.reps == null) && (set.duration_seconds != null || set.distance_meters != null);
}

export function hasExplicitTarget(set: HevySet | null): boolean {
  if (!set) return false;
  return set.weight_kg != null || set.reps != null || set.duration_seconds != null || set.distance_meters != null;
}
