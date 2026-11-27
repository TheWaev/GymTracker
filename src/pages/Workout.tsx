import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { api, type Exercise, type Machine, type Workout, type WorkoutSet } from '../api';
import { useUser } from '../auth';
import { CheckIcon, DumbbellIcon, PlusIcon, ScanIcon, TrashIcon } from '../components/Icons';
import { Header } from '../components/Layout';
import { SetLogger, type SetDraft } from '../components/SetLogger';
import { formatDate, formatDuration, formatTime, formatWeight, KIND_LABELS, volume } from '../format';

function draftFrom(s: WorkoutSet | undefined): SetDraft {
  return s ? { weight: s.weight, reps: s.reps, kind: s.kind === 'warmup' ? 'working' : s.kind, rpe: null, notes: '' }
    : { weight: 0, reps: 10, kind: 'working', rpe: null, notes: '' };
}

function ExerciseCard({ exercise, workoutId, open, editable, onOpen, onChange }: {
  exercise: Exercise; workoutId: number; open: boolean; editable: boolean; onOpen: () => void; onChange: () => Promise<void>;
}) {
  const user = useUser();
  const [previous, setPrevious] = useState<WorkoutSet[] | null>(null);
  const [editing, setEditing] = useState<WorkoutSet | null>(null);

  useEffect(() => {
    const q = exercise.machine_id ? `machine_id=${exercise.machine_id}` : `name=${encodeURIComponent(exercise.name)}`;
    api<WorkoutSet[]>(`/api/exercises/previous?${q}&exclude_workout=${workoutId}`).then(setPrevious).catch(() => setPrevious([]));
  }, [exercise.machine_id, exercise.name, workoutId]);

  const lastLogged = exercise.sets[exercise.sets.length - 1];
  // Prefill from this session's last set, otherwise the matching set from last time.
  const prefill = lastLogged ?? previous?.[exercise.sets.length] ?? previous?.[previous.length - 1];

  async function addSet(d: SetDraft) {
    await api(`/api/exercises/${exercise.id}/sets`, { body: { ...d, unit: user.unit } });
    await onChange();
  }
  async function saveSet(d: SetDraft) {
    await api(`/api/sets/${editing!.id}`, { method: 'PATCH', body: d });
    setEditing(null);
    await onChange();
  }
  async function deleteSet() {
    await api(`/api/sets/${editing!.id}`, { method: 'DELETE' });
    setEditing(null);
    await onChange();
  }
  async function deleteExercise() {
    if (exercise.sets.length && !confirm(`Remove ${exercise.name} and its ${exercise.sets.length} sets?`)) return;
    await api(`/api/exercises/${exercise.id}`, { method: 'DELETE' });
    await onChange();
  }

  return (
    <section id={`exercise-${exercise.id}`} className="card exercise-card" style={open ? { borderColor: 'var(--line-strong)' } : undefined}>
      <div className="spread">
        <button className="grow" onClick={onOpen} style={{ all: 'unset', cursor: 'pointer', flex: 1, minWidth: 0 }}>
          <h3>{exercise.name}</h3>
          {previous && previous.length > 0 && (
            <div className="label" style={{ marginTop: 2 }}>
              Last time: {previous.filter((s) => s.kind !== 'warmup').map((s) => `${Number(s.weight.toFixed(2))}×${s.reps}`).join(', ') || 'warm-ups only'}
            </div>
          )}
        </button>
        {exercise.machine_id && (
          <Link to={`/machines/${exercise.machine_id}`} className="icon-btn" aria-label={`${exercise.name} instructions`}><DumbbellIcon /></Link>
        )}
        {editable && <button className="icon-btn" onClick={deleteExercise} aria-label={`Remove ${exercise.name}`}><TrashIcon /></button>}
      </div>

      {exercise.sets.length > 0 && (
        <table className="set-table">
          <thead>
            <tr><th className="label">Set</th><th className="label">Weight</th><th className="label">Reps</th><th className="label">Type</th></tr>
          </thead>
          <tbody>
            {exercise.sets.map((s, i) => (
              <tr key={s.id} className={editable ? 'editable' : undefined}
                onClick={editable ? () => { onOpen(); setEditing(s); } : undefined}
                aria-selected={editing?.id === s.id}>
                <td className="num">{s.kind === 'warmup' ? 'W' : i + 1 - exercise.sets.slice(0, i).filter((x) => x.kind === 'warmup').length}</td>
                <td className="weight">{formatWeight(s.weight, s.unit)}</td>
                <td>{s.reps}{s.rpe ? <span className="muted"> @{s.rpe}</span> : null}</td>
                <td><span className={`kind-tag ${s.kind}`}>{KIND_LABELS[s.kind]}</span>{s.notes && <div className="muted" style={{ fontSize: '0.75rem' }}>{s.notes}</div>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      {editable && open && (editing ? (
        <SetLogger key={`edit-${editing.id}`} unit={user.unit} editing={editing}
          initial={{ weight: editing.weight, reps: editing.reps, kind: editing.kind, rpe: editing.rpe, notes: editing.notes ?? '' }}
          onSubmit={saveSet} onDelete={deleteSet} onCancel={() => setEditing(null)} />
      ) : previous !== null && (
        <SetLogger key={`new-${exercise.id}`} unit={user.unit} initial={draftFrom(prefill)} onSubmit={addSet} />
      ))}
      {editable && !open && (
        <button className="btn small" style={{ justifySelf: 'start' }} onClick={onOpen}><PlusIcon />Add set</button>
      )}
    </section>
  );
}

function AddExerciseSheet({ workoutId, onAdded }: { workoutId: number; onAdded: (exerciseId: number) => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const navigate = useNavigate();
  const [machines, setMachines] = useState<Machine[]>([]);
  const [names, setNames] = useState<string[]>([]);
  const [name, setName] = useState('');

  function open() {
    dialog.current?.showModal();
    api<Machine[]>('/api/machines').then(setMachines).catch(() => {});
    api<string[]>('/api/exercise-names').then(setNames).catch(() => {});
  }
  async function add(body: { machine_id?: number; name?: string }) {
    const r = await api<{ exercise_id: number }>(`/api/workouts/${workoutId}/exercises`, { body });
    dialog.current?.close();
    setName('');
    onAdded(r.exercise_id);
  }
  function submit(e: FormEvent) {
    e.preventDefault();
    const n = name.trim();
    if (!n) return;
    const machine = machines.find((m) => m.name.toLowerCase() === n.toLowerCase());
    add(machine ? { machine_id: machine.id } : { name: n });
  }

  return (
    <>
      <div className="row">
        <button className="btn primary grow" onClick={() => navigate('/scan')}><ScanIcon />Scan machine</button>
        <button className="btn grow" onClick={open}><PlusIcon />Add exercise</button>
      </div>
      <dialog ref={dialog} className="sheet" onClick={(e) => e.target === dialog.current && dialog.current?.close()}>
        <div className="stack">
          <div className="spread">
            <h2>Add exercise</h2>
            <button className="btn small" onClick={() => dialog.current?.close()}>Close</button>
          </div>
          <form className="row" onSubmit={submit}>
            <input className="input grow" list="exercise-names" placeholder="Exercise name, e.g. Dumbbell curl" value={name}
              onChange={(e) => setName(e.target.value)} />
            <datalist id="exercise-names">{names.map((n) => <option key={n} value={n} />)}</datalist>
            <button className="btn primary">Add</button>
          </form>
          <span className="label">Machines</span>
          <ul className="card flush list" style={{ maxHeight: '45dvh', overflowY: 'auto' }}>
            {machines.map((m) => (
              <li key={m.id}>
                <button className="list-item" style={{ all: 'unset', boxSizing: 'border-box', display: 'flex', width: '100%', minHeight: 56, padding: '10px 16px', cursor: 'pointer' }}
                  onClick={() => add({ machine_id: m.id })}>
                  <div className="grow">
                    <div style={{ fontWeight: 500 }}>{m.name}</div>
                    <div className="muted" style={{ fontSize: '0.8125rem' }}>{m.model}</div>
                  </div>
                </button>
              </li>
            ))}
          </ul>
        </div>
      </dialog>
    </>
  );
}

export function WorkoutPage() {
  const { id } = useParams();
  const { hash } = useLocation();
  const navigate = useNavigate();
  const user = useUser();
  const [workout, setWorkout] = useState<Workout | null>(null);
  const [openId, setOpenId] = useState<number | null>(() => Number(hash.replace('#exercise-', '')) || null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try { setWorkout(await api<Workout>(`/api/workouts/${id}`)); } catch (e) { setError((e as Error).message); }
  }, [id]);
  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    if (!workout || !openId) return;
    document.getElementById(`exercise-${openId}`)?.scrollIntoView({ block: 'start', behavior: 'smooth' });
    // Only scroll when the page first loads or an exercise is added.
  }, [workout?.exercises.length]);

  async function update(body: Record<string, unknown>) {
    setWorkout(await api<Workout>(`/api/workouts/${id}`, { method: 'PATCH', body }));
  }
  async function rename() {
    const name = prompt('Workout name', workout!.name);
    if (name?.trim()) await update({ name });
  }
  async function remove() {
    if (!confirm('Delete this workout and all its sets?')) return;
    await api(`/api/workouts/${id}`, { method: 'DELETE' });
    navigate('/', { replace: true });
  }

  if (error) return (<><Header title="Workout" back /><main className="page"><p className="error">{error}</p></main></>);
  if (!workout) return <Header title="" back />;

  const live = !workout.finished_at;
  const allSets = workout.exercises.flatMap((e) => e.sets);
  const open = openId ?? (live ? workout.exercises[workout.exercises.length - 1]?.id : null);

  return (
    <>
      <Header title={workout.name} back />
      <main className="page">
        <div className="stack" style={{ gap: 6 }}>
          {live ? <span className="badge live" style={{ justifySelf: 'start' }}><span className="lamp" />In progress</span>
            : <span className="label">{formatDate(workout.started_at)} · {formatTime(workout.started_at)}</span>}
          <button onClick={rename} style={{ all: 'unset', cursor: 'pointer' }}><h1>{workout.name}</h1></button>
          <span className="muted mono" style={{ fontSize: '0.8125rem' }}>
            {formatDuration(workout.started_at, workout.finished_at)} · {allSets.length} sets · {Math.round(volume(allSets, user.unit)).toLocaleString('en-GB')} {user.unit} volume
          </span>
        </div>

        {workout.exercises.length === 0 && (
          <div className="card empty"><p>No exercises yet. Scan a machine's QR code or add one from the list.</p></div>
        )}

        {workout.exercises.map((e) => (
          <ExerciseCard key={e.id} exercise={e} workoutId={workout.id} open={open === e.id} editable={live}
            onOpen={() => setOpenId(e.id)} onChange={load} />
        ))}

        {live ? (
          <>
            <AddExerciseSheet workoutId={workout.id} onAdded={async (exId) => { setOpenId(exId); await load(); }} />
            <button className="btn large block" onClick={() => update({ finished: true })} disabled={allSets.length === 0}>
              <CheckIcon />Finish workout
            </button>
          </>
        ) : (
          <div className="row">
            <button className="btn grow" onClick={() => update({ finished: false })}>Resume workout</button>
            <button className="btn danger" onClick={remove}><TrashIcon />Delete</button>
          </div>
        )}
        {live && allSets.length === 0 && workout.exercises.length === 0 && (
          <button className="btn danger block" onClick={remove}>Discard workout</button>
        )}
      </main>
    </>
  );
}
