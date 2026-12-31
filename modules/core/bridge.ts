/**
 * modules/core/bridge.ts – EINZIGE erlaubte Datenschnittstelle für Screens.
 *
 * Phase 3 – Architekturregel: Screens greifen NICHT mehr direkt auf
 * `src/lib/store` (AsyncStorage) oder Backend-Endpunkte zu, sondern nur
 * noch hierher. Der Bridge:
 *   1. schreibt lokal in den bewährten AthletOS-Store (Offline-first bleibt),
 *   2. spiegelt jede relevante Änderung in den PersonalOS-Sync (entries),
 *   3. deckt denselben Funktionsumfang wie store.ts ab (1:1 weitergereicht).
 *
 * Migration: Screens tauschen nur den Import-Pfad
 *   `../src/lib/store` → `@personalos/core`
 * – ihre Logik bleibt unverändert und testbar.
 */
import {
  addEvent as storeAddEvent, updateEvent as storeUpdateEvent,
  deleteEvent as storeDeleteEvent, addEventsBulk as storeAddEventsBulk,
  addTask as storeAddTask, toggleTask as storeToggleTask, deleteTask as storeDeleteTask,
  addTasksBulk as storeAddTasksBulk,
  addTraining as storeAddTraining, deleteTraining as storeDeleteTraining,
  addMeal as storeAddMeal, deleteMeal as storeDeleteMeal, addMealsBulk as storeAddMealsBulk,
  upsertSleep as storeUpsertSleep,
  addProject as storeAddProject, updateProject as storeUpdateProject,
  deleteProject as storeDeleteProject, addProjectTask as storeAddProjectTask,
  toggleProjectTask as storeToggleProjectTask,
  addSubject as storeAddSubject, deleteSubject as storeDeleteSubject,
  upsertRecovery as storeUpsertRecovery, updateSettings as storeUpdateSettings,
  addRecipe as storeAddRecipe, deleteRecipe as storeDeleteRecipe,
  addShoppingItem as storeAddShoppingItem, toggleShoppingItem as storeToggleShoppingItem,
  deleteShoppingItem as storeDeleteShoppingItem, clearDoneShopping as storeClearDoneShopping,
  recipeToShopping as storeRecipeToShopping,
  addWorkoutPlan as storeAddWorkoutPlan, updateWorkoutPlan as storeUpdateWorkoutPlan,
  deleteWorkoutPlan as storeDeleteWorkoutPlan, addPlanExercise as storeAddPlanExercise,
  deletePlanExercise as storeDeletePlanExercise,
  setSubjectPausedMonth as storeSetSubjectPausedMonth,
  setSubjectActiveFrom as storeSetSubjectActiveFrom,
} from '@personalos/store';
import { useDB } from '@personalos/store';
import { pushEntry } from './api';

// useDB wird 1:1 durchgereicht (Screen-Code bleibt identisch)
export { useDB };
export const useSettings = () => useDB().settings;

/** Spiegelt eine Store-Änderung in den PersonalOS-Sync (best effort, nie blockierend). */
function mirror(category: string, metric: string, value: any, unit: string, date: string, source = 'manual') {
  pushEntry({ category, metric, value, unit, date, source }).catch(() => { });
}

const today = () => new Date().toISOString().slice(0, 10);

/* ---------- CalendarOS ---------- */

export const addEvent = (e: any) => {
  storeAddEvent(e);
  mirror('calendar', 'event_created', e.title, 'text', e.start?.slice(0, 10) ?? today(), 'calendar');
};
export const updateEvent = storeUpdateEvent;
export const deleteEvent = storeDeleteEvent;
export const addEventsBulk = (list: any[]) => { storeAddEventsBulk(list); };

/* ---------- Tasks / ProjectOS ---------- */

export const addTask = (t: any) => {
  storeAddTask(t);
  mirror('productivity', 'task_created', t.title, 'text', t.due ?? today());
};
export const toggleTask = storeToggleTask;
export const deleteTask = storeDeleteTask;
export const addTasksBulk = storeAddTasksBulk;

export const addProject = (p: any) => {
  storeAddProject(p);
  mirror('goals', 'project_created', p.title, 'text', today());
};
export const updateProject = storeUpdateProject;
export const deleteProject = storeDeleteProject;
export const addProjectTask = storeAddProjectTask;
export const toggleProjectTask = storeToggleProjectTask;

/* ---------- AthleticOS ---------- */

export const addTraining = (t: any) => {
  storeAddTraining(t);
  mirror('fitness', 'workout_minutes', t.duration, 'min', t.date, 'athleticos');
  if (t.distance) mirror('fitness', 'run_km', t.distance, 'km', t.date, 'athleticos');
};
export const deleteTraining = storeDeleteTraining;

export const addWorkoutPlan = (p: any) => { storeAddWorkoutPlan(p); };
export const updateWorkoutPlan = storeUpdateWorkoutPlan;
export const deleteWorkoutPlan = storeDeleteWorkoutPlan;
export const addPlanExercise = storeAddPlanExercise;
export const deletePlanExercise = storeDeletePlanExercise;

/* ---------- Recovery / HealthOS ---------- */

export const upsertRecovery = (r: any) => {
  storeUpsertRecovery(r);
  if (r.sleepHours != null) mirror('sleep', 'sleep_duration', r.sleepHours, 'h', r.date);
  if (r.sleepQuality != null) mirror('sleep', 'sleep_quality_subj', r.sleepQuality, 'scale_1_5', r.date);
  if (r.wellbeing != null) mirror('mood', 'wellbeing_mood', r.wellbeing, 'scale_1_5', r.date);
};

export const upsertSleep = (s: any) => {
  storeUpsertSleep(s);
  if (s.quality != null) mirror('sleep', 'sleep_quality_subj', s.quality, 'scale_1_5', s.date);
};

/* ---------- Nutrition ---------- */

export const addMeal = (m: any) => {
  storeAddMeal(m);
  mirror('nutrition', 'meal_logged', true, 'bool', m.date);
};
export const deleteMeal = storeDeleteMeal;
export const addMealsBulk = (list: any[]) => { storeAddMealsBulk(list); };
export const addRecipe = storeAddRecipe;
export const deleteRecipe = storeDeleteRecipe;
export const addShoppingItem = storeAddShoppingItem;
export const toggleShoppingItem = storeToggleShoppingItem;
export const deleteShoppingItem = storeDeleteShoppingItem;
export const clearDoneShopping = storeClearDoneShopping;
export const recipeToShopping = storeRecipeToShopping;

/* ---------- LearnOS / Core ---------- */

export const addSubject = storeAddSubject;
export const deleteSubject = storeDeleteSubject;
export const updateSettings = storeUpdateSettings;

export const setSubjectPausedMonth = (id: string, month: number | undefined) => storeSetSubjectPausedMonth(id, month);
export const setSubjectActiveFrom = (id: string, month: number | undefined) => storeSetSubjectActiveFrom(id, month);
export const mirrorStudyTime = (date: string, minutes: number, metric = 'study_minutes') =>
  mirror('school', metric, minutes, 'min', date);


// Stundenplan-Pausen-/Aktiv-Regeln (aus store.ts 1:1 durchgereicht)
