import { useState } from 'react';
import { Button } from '@/components/forms/Button';
import { SelectField, TextField, Toggle } from '@/components/forms/fields';
import { useToast } from '@/components/feedback/Toast';
import { saveExercise } from '@/database/repo';
import type { Equipment, Exercise, MuscleGroup } from '@/types';
import { EQUIPMENT_LABELS, MUSCLE_LABELS } from './labels';

export function ExerciseForm({ initial, onDone }: { initial?: Partial<Exercise>; onDone: (e?: Exercise) => void }) {
  const [e, setE] = useState<Partial<Exercise>>({ muscleGroup: 'chest', equipment: 'barbell', ...initial });
  const toast = useToast();
  const save = async () => {
    try {
      const saved = await saveExercise({ ...e, name: e.name!.trim(), muscleGroup: e.muscleGroup!, equipment: e.equipment!, isCustom: initial?.id ? initial.isCustom : true } as Exercise);
      toast.show(`${saved.name} saved`);
      onDone(saved);
    } catch (err) {
      toast.error(err);
    }
  };
  return (
    <div className="grid gap-3">
      <TextField label="Name" value={e.name} onChange={(name) => setE({ ...e, name })} placeholder="e.g. Incline cable fly" />
      <div className="grid grid-cols-2 gap-3">
        <SelectField label="Muscle group" value={e.muscleGroup} onChange={(muscleGroup) => setE({ ...e, muscleGroup })} options={Object.entries(MUSCLE_LABELS).map(([value, label]) => ({ value: value as MuscleGroup, label }))} />
        <SelectField label="Equipment" value={e.equipment} onChange={(equipment) => setE({ ...e, equipment, bodyweight: equipment === 'bodyweight' ? true : e.bodyweight })} options={Object.entries(EQUIPMENT_LABELS).map(([value, label]) => ({ value: value as Equipment, label }))} />
      </div>
      <TextField label="Variation (optional)" value={e.variation} onChange={(variation) => setE({ ...e, variation })} placeholder="e.g. Close grip, paused" />
      <Toggle label="One side at a time" description="Enter load and reps for one side; volume counts both sides." checked={!!e.unilateral} onChange={(unilateral) => setE({ ...e, unilateral })} />
      <Toggle label="Bodyweight exercise" description="Only added weight counts as volume; unloaded sets are tracked by reps." checked={!!e.bodyweight} onChange={(bodyweight) => setE({ ...e, bodyweight })} />
      <TextField label="Notes" value={e.notes} onChange={(notes) => setE({ ...e, notes })} multiline />
      <p className="text-xs text-faint">Different equipment is a different exercise for progress tracking — a barbell bench and a Smith machine bench are never compared.</p>
      <div className="flex gap-2">
        <Button variant="ghost" onClick={() => onDone()}>
          Cancel
        </Button>
        <Button variant="primary" className="flex-1" disabled={!e.name?.trim()} onClick={save}>
          Save exercise
        </Button>
      </div>
    </div>
  );
}
