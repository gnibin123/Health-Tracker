import type { PlanDay } from '@/types';
import { defaultPlan } from '@/database/defaults';
import { uid } from '@/utils/id';

const d = (name: string, kind: PlanDay['kind'], templateId?: string): PlanDay => ({ id: uid('pd'), name, kind, templateId });

export const PLAN_PRESETS: { id: string; name: string; description: string; days: () => PlanDay[] }[] = [
  { id: 'five', name: 'Five-day split', description: 'Chest & shoulders, back, arms, conditioning, legs, optional cardio, rest', days: () => defaultPlan().days.map((x) => ({ ...x, id: uid('pd') })) },
  {
    id: 'upper-lower',
    name: 'Upper / lower, 4 days',
    description: 'Two upper and two lower sessions with cardio and rest days between',
    days: () => [d('Upper A', 'strength'), d('Lower A', 'strength'), d('Cardio', 'optional'), d('Upper B', 'strength'), d('Lower B', 'strength'), d('Optional cardio', 'optional'), d('Rest', 'rest')],
  },
  {
    id: 'full-body',
    name: 'Full body, 3 days',
    description: 'Three full-body sessions on alternate days',
    days: () => [d('Full body A', 'strength'), d('Walk or cardio', 'optional'), d('Full body B', 'strength'), d('Rest', 'rest'), d('Full body C', 'strength'), d('Optional cardio', 'optional'), d('Rest', 'rest')],
  },
];
