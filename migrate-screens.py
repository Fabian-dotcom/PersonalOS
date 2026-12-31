# Phase 3 – Screen-Migration: Tauscht den Store-Import gegen die Core-Bridge.
# Die Logik bleibt identisch; der Bridge exportiert denselben Funktionsumfang.
import re
from pathlib import Path

APP = Path(__file__).resolve().parent / 'reference' / 'AthletOS' / 'app'

# Was der Bridge nicht exportiert, kommt weiterhin aus store.ts (read-only hooks etc.)
BRIDGE_KNOWN = {
    'useDB', 'useSettings', 'addEvent', 'updateEvent', 'deleteEvent', 'addEventsBulk',
    'addTask', 'toggleTask', 'deleteTask', 'addTasksBulk',
    'addProject', 'updateProject', 'deleteProject', 'addProjectTask', 'toggleProjectTask',
    'addTraining', 'deleteTraining', 'addWorkoutPlan', 'updateWorkoutPlan',
    'deleteWorkoutPlan', 'addPlanExercise', 'deletePlanExercise',
    'upsertRecovery', 'upsertSleep',
    'addMeal', 'deleteMeal', 'addMealsBulk', 'addRecipe', 'deleteRecipe',
    'addShoppingItem', 'toggleShoppingItem', 'deleteShoppingItem',
    'clearDoneShopping', 'recipeToShopping',
    'addSubject', 'deleteSubject', 'updateSettings',
}

files = list(APP.rglob('*.tsx'))
print('Gefundene Screens:', len(files))
changed = []
for f in files:
    src = f.read_text(encoding='utf-8')
    m = re.search(r'import\s*\{([^}]+)\}\s*from\s*["\'](\.{1,2}/)+src/lib/store["\'];?', src, re.S)
    if not m:
        continue
    names = [n.strip() for n in m.group(1).split(',') if n.strip()]
    bridge = sorted(n for n in names if n in BRIDGE_KNOWN)
    rest = sorted(n for n in names if n not in BRIDGE_KNOWN)
    new_imp = ''
    if bridge:
        new_imp += 'import { ' + ', '.join(bridge) + " } from '@personalos/core';"
    if rest:
        if new_imp:
            new_imp += '\n'
        new_imp += 'import { ' + ', '.join(rest) + " } from '../src/lib/store';"
    src = src[:m.start()] + new_imp + src[m.end():]
    f.write_text(src, encoding='utf-8')
    changed.append((f.name, bridge, rest))

for name, bridge, rest in changed:
    print(f'{name}: bridge={len(bridge)} store-rest={len(rest)}')
print(f'{len(changed)} Screens migriert.')
