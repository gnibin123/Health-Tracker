import { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Plus, Search } from 'lucide-react';
import { Sheet } from '@/components/feedback/Sheet';
import { Button } from '@/components/forms/Button';
import { SelectField } from '@/components/forms/fields';
import { db } from '@/database/db';
import type { Equipment, Exercise, MuscleGroup } from '@/types';
import { EQUIPMENT_LABELS, MUSCLE_LABELS } from './labels';
import { ExerciseForm } from './ExerciseForm';

export function useExerciseFilter(list: Exercise[] | undefined, q: string, muscle?: MuscleGroup | 'all', equip?: Equipment | 'all') {
  return useMemo(() => {
    const t = q.trim().toLowerCase();
    return (list ?? [])
      .filter((e) => !e.archived)
      .filter((e) => (!muscle || muscle === 'all' || e.muscleGroup === muscle) && (!equip || equip === 'all' || e.equipment === equip))
      .filter((e) => !t || `${e.name} ${e.variation ?? ''} ${EQUIPMENT_LABELS[e.equipment]} ${MUSCLE_LABELS[e.muscleGroup]}`.toLowerCase().includes(t))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [list, q, muscle, equip]);
}

export function ExerciseFilters({ q, setQ, muscle, setMuscle, equip, setEquip }: { q: string; setQ: (v: string) => void; muscle: MuscleGroup | 'all'; setMuscle: (v: MuscleGroup | 'all') => void; equip: Equipment | 'all'; setEquip: (v: Equipment | 'all') => void }) {
  return (
    <div className="grid gap-2">
      <label className="relative block">
        <Search size={17} className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-faint" />
        <input type="search" className="field pl-10" placeholder="Search exercises" aria-label="Search exercises" value={q} onChange={(e) => setQ(e.target.value)} />
      </label>
      <div className="grid grid-cols-2 gap-2">
        <SelectField hideLabel label="Muscle group" value={muscle} onChange={setMuscle} options={[{ value: 'all' as const, label: 'All muscles' }, ...Object.entries(MUSCLE_LABELS).map(([value, label]) => ({ value: value as MuscleGroup, label }))]} />
        <SelectField hideLabel label="Equipment" value={equip} onChange={setEquip} options={[{ value: 'all' as const, label: 'All equipment' }, ...Object.entries(EQUIPMENT_LABELS).map(([value, label]) => ({ value: value as Equipment, label }))]} />
      </div>
    </div>
  );
}

export function ExercisePicker({ open, onClose, onPick }: { open: boolean; onClose: () => void; onPick: (e: Exercise) => void }) {
  const list = useLiveQuery(() => db.exercises.toArray(), []);
  const [q, setQ] = useState('');
  const [muscle, setMuscle] = useState<MuscleGroup | 'all'>('all');
  const [equip, setEquip] = useState<Equipment | 'all'>('all');
  const [creating, setCreating] = useState(false);
  const shown = useExerciseFilter(list, q, muscle, equip);
  return (
    <Sheet open={open} onClose={onClose} title={creating ? 'New exercise' : 'Add exercise'}>
      {creating ? (
        <ExerciseForm
          initial={{ name: q }}
          onDone={(e) => {
            setCreating(false);
            if (e) {
              onPick(e);
              onClose();
            }
          }}
        />
      ) : (
        <div className="grid gap-3">
          <ExerciseFilters q={q} setQ={setQ} muscle={muscle} setMuscle={setMuscle} equip={equip} setEquip={setEquip} />
          <ul className="grid gap-1">
            {shown.map((e) => (
              <li key={e.id}>
                <button
                  type="button"
                  className="flex min-h-12 w-full items-center justify-between gap-3 rounded-xl px-3 text-left hover:bg-raised"
                  onClick={() => {
                    onPick(e);
                    onClose();
                  }}
                >
                  <span>
                    <span className="block text-sm font-medium">{e.name}</span>
                    <span className="block text-xs text-faint">
                      {MUSCLE_LABELS[e.muscleGroup]}, {EQUIPMENT_LABELS[e.equipment].toLowerCase()}
                      {e.unilateral ? ', per side' : ''}
                    </span>
                  </span>
                  <Plus size={18} className="text-faint" />
                </button>
              </li>
            ))}
          </ul>
          {!shown.length && <p className="py-4 text-center text-sm text-muted">No exercises match. Create it as a custom exercise.</p>}
          <Button icon={<Plus size={16} />} onClick={() => setCreating(true)}>
            Create custom exercise
          </Button>
        </div>
      )}
    </Sheet>
  );
}
