/**
 * modules/core/index.ts – Barrel: die EINZIGE erlaubte Import-Quelle für
 * Screens (`@personalos/core`). Vereint Sync-API (api.ts) und Store-Bridge
 * (bridge.ts), ohne Export-Kollisionen: Bridge-Funktionen dominieren.
 */
export {
  useDB, useSettings,
  addEvent, updateEvent, deleteEvent, addEventsBulk,
  addTask, toggleTask, deleteTask, addTasksBulk,
  addProject, updateProject, deleteProject, addProjectTask, toggleProjectTask,
  addTraining, deleteTraining, addWorkoutPlan, updateWorkoutPlan,
  deleteWorkoutPlan, addPlanExercise, deletePlanExercise,
  upsertRecovery, upsertSleep,
  addMeal, deleteMeal, addMealsBulk, addRecipe, deleteRecipe,
  addShoppingItem, toggleShoppingItem, deleteShoppingItem,
  clearDoneShopping, recipeToShopping,
  addSubject, deleteSubject, updateSettings,
  mirrorStudyTime,
} from './bridge';
export {
  API_BASE, initSync, registerAppStateFlush, initImports,
  pushEntry, useEntries, useSyncStatus, useConflicts, fetchServerConflicts,
  saveCheckin, getRecovery, parseVoice, confirmVoice, importGarmin, todayISO,
  usePendingImports,
} from './api';
export {
  initRegistry, useRegistry, validateMetric,
  resolveMetricId,
  registryCheckinSections, registryAutomaticMetrics,
  type Registry, type RegistryMetric,
} from './registry';
