import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { Archive, ArchiveRestore, Pencil, Plus, TrendingUp } from 'lucide-react';
import { BackLink, Badge, Card, PageHeader } from '@/components/cards/Card';
import { Button, IconButton } from '@/components/forms/Button';
import { useToast } from '@/components/feedback/Toast';
import { db } from '@/database/db';
import { saveExercise } from '@/database/repo';
import type { Equipment, Exercise, MuscleGroup } from '@/types';
import { ExerciseFilters, useExerciseFilter } from './ExercisePicker';
import { ExerciseForm } from './ExerciseForm';
import { EQUIPMENT_LABELS, MUSCLE_LABELS } from './labels';

export function ExerciseLibraryPage() {
  const list = useLiveQuery(() => db.exercises.toArray(), []);
  const [q, setQ] = useState('');
  const [muscle, setMuscle] = useState<MuscleGroup | 'all'>('all');
  const [equip, setEquip] = useState<Equipment | 'all'>('all');
  const [editing, setEditing] = useState<Partial<Exercise>>();
  const toast = useToast();
  const shown = useExerciseFilter(list, q, muscle, equip);
  const archived = (list ?? []).filter((e) => e.archived);

  return (
    <div>
      <PageHeader back={<BackLink to="/train" label="Train" />} title="Exercise library" sub={`${shown.length} exercises`} action={<Button variant="primary" icon={<Plus size={16} />} onClick={() => setEditing({})}>Custom</Button>} />
      {editing && (
        <Card raised className="mb-4">
          <ExerciseForm initial={editing} onDone={() => setEditing(undefined)} />
        </Card>
      )}
      <ExerciseFilters q={q} setQ={setQ} muscle={muscle} setMuscle={setMuscle} equip={equip} setEquip={setEquip} />
      <ul className="mt-4 grid gap-2 md:grid-cols-2">
        {shown.map((e) => (
          <li key={e.id} className="card flex items-center gap-2 p-3 pl-4">
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2 font-medium">
                {e.name} {e.isCustom && <Badge tone="cyan">custom</Badge>}
              </div>
              <div className="text-xs text-faint">
                {MUSCLE_LABELS[e.muscleGroup]}, {EQUIPMENT_LABELS[e.equipment].toLowerCase()}
                {e.variation ? `, ${e.variation}` : ''}
                {e.unilateral ? ', per side' : ''}
              </div>
            </div>
            <Link to={`/train/strength/${e.id}`} aria-label={`${e.name} progress`} className="flex size-11 items-center justify-center rounded-xl text-muted hover:bg-raised hover:text-ink">
              <TrendingUp size={17} />
            </Link>
            <IconButton label={`Edit ${e.name}`} onClick={() => setEditing(e)}>
              <Pencil size={16} />
            </IconButton>
            <IconButton label={`Archive ${e.name}`} onClick={async () => { await saveExercise({ ...e, archived: true }); toast.show(`${e.name} archived — history is kept`, { action: { label: 'Undo', onClick: () => saveExercise({ ...e, archived: false }).then(() => undefined) } }); }}>
              <Archive size={16} />
            </IconButton>
          </li>
        ))}
      </ul>
      {archived.length > 0 && (
        <details className="mt-6">
          <summary className="cursor-pointer text-sm text-muted">Archived ({archived.length})</summary>
          <ul className="mt-2 grid gap-2">
            {archived.map((e) => (
              <li key={e.id} className="card flex items-center justify-between p-3 pl-4 text-sm">
                {e.name} ({EQUIPMENT_LABELS[e.equipment].toLowerCase()})
                <IconButton label={`Restore ${e.name}`} onClick={() => saveExercise({ ...e, archived: false })}>
                  <ArchiveRestore size={16} />
                </IconButton>
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}
