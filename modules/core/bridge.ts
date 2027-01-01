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
  const id = storeAddEvent(e);
  mirror('calendar', 'event_created', e.title, 'text', e.start?.slice(0, 10) ?? today(), 'calendar');
  return id;
};
export const updateEvent = (id: string, patch: any) => {
  storeUpdateEvent(id, patch);
  mirror('calendar', 'event_updated', patch.title ?? id, 'text', patch.start?.slice(0, 10) ?? today(), 'calendar');
};
export const deleteEvent = (id: string) => {
  storeDeleteEvent(id);
  mirror('calendar', 'event_deleted', id, 'text', today(), 'calendar');
};
export const addEventsBulk = (list: any[]) => {
  storeAddEventsBulk(list);
  for (const e of list) mirror('calendar', 'event_created', e.title, 'text', e.start?.slice(0, 10) ?? today(), 'calendar');
};

/* ---------- Tasks / ProjectOS ---------- */

export const addTask = (t: any) => {
  storeAddTask(t);
  mirror('productivity', 'task_created', t.title, 'text', t.due ?? today());
};
export const toggleTask = (id: string) => {
  storeToggleTask(id);
  mirror('productivity', 'task_toggled', id, 'text', today());
};
export const deleteTask = (id: string) => {
  storeDeleteTask(id);
  mirror('productivity', 'task_deleted', id, 'text', today());
};
export const addTasksBulk = (list: any[]) => {
  storeAddTasksBulk(list);
  for (const t of list) mirror('productivity', 'task_created', t.title, 'text', t.due ?? today());
};

export const addProject = (p: any) => {
  storeAddProject(p);
  mirror('goals', 'project_created', p.title, 'text', today());
};
export const updateProject = (id: string, patch: any) => {
  storeUpdateProject(id, patch);
  mirror('goals', 'project_updated', patch.title ?? id, 'text', today());
};
export const deleteProject = (id: string) => {
  storeDeleteProject(id);
  mirror('goals', 'project_deleted', id, 'text', today());
};
export const addProjectTask = (projectId: string, title: string) => {
  storeAddProjectTask(projectId, title);
  mirror('goals', 'project_task_created', title, 'text', today());
};
export const toggleProjectTask = (projectId: string, taskId: string) => {
  storeToggleProjectTask(projectId, taskId);
  mirror('goals', 'project_task_toggled', taskId, 'text', today());
};

/* ---------- AthleticOS ---------- */

export const addTraining = (t: any) => {
  storeAddTraining(t);
  mirror('fitness', 'workout_minutes', t.duration, 'min', t.date, 'athleticos');
  if (t.distance) mirror('fitness', 'run_km', t.distance, 'km', t.date, 'athleticos');
};
export const deleteTraining = (id: string) => {
  storeDeleteTraining(id);
  mirror('fitness', 'workout_deleted', id, 'text', today(), 'athleticos');
};

export const addWorkoutPlan = (p: any) => { storeAddWorkoutPlan(p); };
export const updateWorkoutPlan = (id: string, patch: any) => {
  storeUpdateWorkoutPlan(id, patch);
  mirror('fitness', 'plan_updated', patch.title ?? id, 'text', today(), 'athleticos');
};
export const deleteWorkoutPlan = (id: string) => {
  storeDeleteWorkoutPlan(id);
  mirror('fitness', 'plan_deleted', id, 'text', today(), 'athleticos');
};
export const addPlanExercise = (planId: string, e: any) => {
  storeAddPlanExercise(planId, e);
  mirror('fitness', 'plan_exercise_created', e.name, 'text', today(), 'athleticos');
};
export const deletePlanExercise = (planId: string, exId: string) => {
  storeDeletePlanExercise(planId, exId);
  mirror('fitness', 'plan_exercise_deleted', exId, 'text', today(), 'athleticos');
};

/* ---------- Recovery / HealthOS ---------- */

export const upsertRecovery = (r: any) => {
  storeUpsertRecovery(r);
  // Registry-konforme Metrik-IDs (registry.json, G7 objektiv/subjektiv getrennt)
  if (r.sleepHours != null) mirror('sleep', 'sleep_duration', r.sleepHours, 'h', r.date);
  if (r.sleepQuality != null) mirror('sleep', 'sleep_quality_subjective', r.sleepQuality, 'scale_1_5', r.date);
  if (r.wellbeing != null) mirror('mood', 'wellbeing_mood', r.wellbeing, 'scale_1_5', r.date);
};

export const upsertSleep = (s: any) => {
  storeUpsertSleep(s);
  if (s.quality != null) mirror('sleep', 'sleep_quality_subjective', s.quality, 'scale_1_5', s.date);
};

/* ---------- Nutrition ---------- */

export const addMeal = (m: any) => {
  storeAddMeal(m);
  mirror('nutrition', 'meals_logged', true, 'bool', m.date);
};
export const deleteMeal = (id: string) => {
  storeDeleteMeal(id);
  mirror('nutrition', 'meal_deleted', id, 'text', today());
};
export const addMealsBulk = (list: any[]) => {
  storeAddMealsBulk(list);
  for (const m of list) mirror('nutrition', 'meals_logged', true, 'bool', m.date);
};
export const addRecipe = (r: any) => {
  storeAddRecipe(r);
  mirror('nutrition', 'recipe_created', r.title, 'text', today());
};
export const deleteRecipe = (id: string) => {
  storeDeleteRecipe(id);
  mirror('nutrition', 'recipe_deleted', id, 'text', today());
};
export const addShoppingItem = (i: any) => {
  storeAddShoppingItem(i);
  mirror('nutrition', 'shopping_item_created', i.title, 'text', today());
};
export const toggleShoppingItem = (id: string) => {
  storeToggleShoppingItem(id);
  mirror('nutrition', 'shopping_item_toggled', id, 'text', today());
};
export const deleteShoppingItem = (id: string) => {
  storeDeleteShoppingItem(id);
  mirror('nutrition', 'shopping_item_deleted', id, 'text', today());
};
export const clearDoneShopping = () => {
  storeClearDoneShopping();
  mirror('nutrition', 'shopping_cleared_done', true, 'bool', today());
};
export const recipeToShopping = (recipeId: string) => {
  storeRecipeToShopping(recipeId);
  mirror('nutrition', 'recipe_to_shopping', recipeId, 'text', today());
};

/* ---------- LearnOS / Core ---------- */

export const addSubject = storeAddSubject;
export const deleteSubject = storeDeleteSubject;
export const updateSettings = storeUpdateSettings;

export const setSubjectPausedMonth = (id: string, month: number | undefined) => storeSetSubjectPausedMonth(id, month);
export const setSubjectActiveFrom = (id: string, month: number | undefined) => storeSetSubjectActiveFrom(id, month);
export const mirrorStudyTime = (date: string, minutes: number, metric = 'study_minutes') =>
  mirror('school', metric, minutes, 'min', date);


// Stundenplan-Pausen-/Aktiv-Regeln (aus store.ts 1:1 durchgereicht)
