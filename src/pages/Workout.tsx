import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { api, type Exercise, type Machine, type Workout, type WorkoutSet } from '../api';
import { useUser } from '../auth';
import { CheckIcon, EditIcon, PlusIcon, ScanIcon, TrashIcon } from '../components/Icons';
import { celebrate, ShineBorder } from '../components/Effects';
import { MachineIcon } from '../components/MachineIcons';
import { Switch, useTravel } from '../components/Switch';
import { inTab, listPosition, SUB_OPTIONS, TAB_OPTIONS, type Sub, type Tab } from './Machines';
import { Header, Toast } from '../components/Layout';
import { CardioLogger, cardioBody, cardioDraftFrom, type CardioDraft } from '../components/CardioLogger';
import { SetLogger, type SetDraft } from '../components/SetLogger';
import { clearWorkoutNotification, NATIVE_SET_LOGGED, syncWorkoutNotification } from '../workoutNotification';
import { cardioSummary, distanceUnit, formatClock, formatDate, formatDuration, formatTime, formatWeight, fromLocalInput, KIND_LABELS, metresTo, toLocalInput, volume } from '../format';

function draftFrom(s: WorkoutSet | undefined, defaultReps: number): SetDraft {
  return s ? { weight: s.weight, reps: s.reps, kind: s.kind === 'warmup' ? 'working' : s.kind, rpe: null, notes: '' }
    : { weight: 0, reps: defaultReps, kind: 'working', rpe: null, notes: '' };
}

// One exercise in the workout. During a live workout only the open one is expanded: the others fold to one line so
// the page stays short, and the open one puts its logger above its sets so "Log set" doesn't move down as sets pile
// up. A finished workout shows every exercise's sets for reading back.
function ExerciseCard({ exercise, workoutId, open, live, onOpen, onChange }: {
  exercise: Exercise; workoutId: number; open: boolean; live: boolean; onOpen: () => void; onChange: () => Promise<void>;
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
  async function addCardio(d: CardioDraft) {
    await api(`/api/exercises/${exercise.id}/sets`, { body: cardioBody(d, user.unit) });
    await onChange();
  }
  async function saveCardio(d: CardioDraft) {
    await api(`/api/sets/${editing!.id}`, { method: 'PATCH', body: cardioBody(d, user.unit) });
    setEditing(null);
    await onChange();
  }
  const cardio = exercise.kind === 'cardio';
  const folded = live && !open;
  const working = exercise.sets.filter((s) => s.kind !== 'warmup');
  const top = working.reduce<WorkoutSet | null>((b, s) => (!b || s.weight > b.weight || (s.weight === b.weight && s.reps > b.reps) ? s : b), null);
  const summary = exercise.sets.length === 0 ? (cardio ? 'No sessions yet' : 'No sets yet')
    : cardio ? `${exercise.sets.length} ${exercise.sets.length === 1 ? 'session' : 'sessions'}`
    : `${exercise.sets.length} ${exercise.sets.length === 1 ? 'set' : 'sets'}${top ? ` · top ${formatWeight(top.weight, top.unit)} × ${top.reps}` : ''}`;

  async function deleteExercise() {
    if (exercise.sets.length && !confirm(`Remove ${exercise.name} and its ${exercise.sets.length} sets?`)) return;
    await api(`/api/exercises/${exercise.id}`, { method: 'DELETE' });
    await onChange();
  }

  return (
    <section id={`exercise-${exercise.id}`} className={`card exercise-card${folded ? ' folded' : ''}`} style={open ? { borderColor: 'var(--line-strong)' } : undefined}>
      <div className="spread">
        {exercise.machine_id ? (
          <Link to={`/machines/${exercise.machine_id}`} aria-label={`${exercise.name}: how to use it`}>
            <MachineIcon machine={exercise} size="sm" />
          </Link>
        ) : <MachineIcon machine={exercise} size="sm" />}
        <button className="grow" onClick={onOpen} aria-expanded={live ? open : undefined} style={{ all: 'unset', cursor: 'pointer', flex: 1, minWidth: 0 }}>
          <h3>{exercise.name}</h3>
          {folded ? <div className="label" style={{ marginTop: 2 }}>{summary}</div> : previous && previous.length > 0 && (
            <div className="label" style={{ marginTop: 2 }}>
              Last time: {cardio
                ? previous.map((s) => cardioSummary(s, user.unit)).join(', ')
                : previous.filter((s) => s.kind !== 'warmup').map((s) => `${Number(s.weight.toFixed(2))}×${s.reps}`).join(', ') || 'warm-ups only'}
            </div>
          )}
        </button>
        <button className="icon-btn" onClick={deleteExercise} aria-label={`Remove ${exercise.name}`}><TrashIcon /></button>
      </div>

      {open && cardio && (editing ? (
        <CardioLogger key={`edit-${editing.id}`} unit={user.unit} levelLabel={exercise.level_label} editing={editing}
          initial={{ ...cardioDraftFrom(editing, user.unit), calories: editing.calories, heart_rate: editing.heart_rate, notes: editing.notes ?? '' }}
          onSubmit={saveCardio} onDelete={deleteSet} onCancel={() => setEditing(null)} />
      ) : previous !== null && (
        <CardioLogger key={`new-${exercise.id}`} unit={user.unit} levelLabel={exercise.level_label}
          initial={cardioDraftFrom(prefill, user.unit)} onSubmit={addCardio} />
      ))}
      {open && !cardio && (editing ? (
        <SetLogger key={`edit-${editing.id}`} unit={user.unit} editing={editing}
          initial={{ weight: editing.weight, reps: editing.reps, kind: editing.kind, rpe: editing.rpe, notes: editing.notes ?? '' }}
          onSubmit={saveSet} onDelete={deleteSet} onCancel={() => setEditing(null)} />
      ) : previous !== null && (
        // Keyed on the set count, so it starts again from the newest set, including ones logged from the notification.
        <SetLogger key={`new-${exercise.id}-${exercise.sets.length}`} unit={user.unit} initial={draftFrom(prefill, user.default_reps)} onSubmit={addSet} />
      ))}
      {!folded && cardio && exercise.sets.length > 0 && (
        <table className="set-table">
          <thead>
            <tr><th className="label">Time</th><th className="label">{distanceUnit(user.unit)}</th><th className="label">{exercise.level_label ?? 'Level'}</th><th className="label">kcal</th></tr>
          </thead>
          <tbody>
            {exercise.sets.map((s) => (
              <tr key={s.id} className="editable" onClick={() => { onOpen(); setEditing(s); }} aria-selected={editing?.id === s.id}>
                <td className="weight">{s.duration_s ? formatClock(s.duration_s) : '–'}</td>
                <td>{s.distance_m ? Number(metresTo(s.distance_m, user.unit).toFixed(2)) : '–'}</td>
                <td>{s.level ?? '–'}</td>
                <td>{s.calories ?? '–'}{s.heart_rate ? <div className="muted" style={{ fontSize: '0.75rem' }}>{s.heart_rate} bpm</div> : null}
                  {s.notes && <div className="muted" style={{ fontSize: '0.75rem' }}>{s.notes}</div>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      {!folded && !cardio && exercise.sets.length > 0 && (
        <table className="set-table">
          <thead>
            <tr><th className="label">Set</th><th className="label">Weight</th><th className="label">Reps</th><th className="label">Type</th></tr>
          </thead>
          <tbody>
            {exercise.sets.map((s, i) => (
              <tr key={s.id} className="editable" onClick={() => { onOpen(); setEditing(s); }}
                aria-selected={editing?.id === s.id}>
                <td className="num">{s.kind === 'warmup' ? 'W' : i + 1 - exercise.sets.slice(0, i).filter((x) => x.kind === 'warmup').length}</td>
                <td className="weight">{formatWeight(s.weight, s.unit)}{s.id === exercise.pb_set_id && <> <span className="pb-tag">PB</span></>}</td>
                <td>{s.reps}{s.rpe ? <span className="muted"> @{s.rpe}</span> : null}</td>
                <td><span className={`kind-tag ${s.kind}`}>{KIND_LABELS[s.kind]}</span>{s.notes && <div className="muted" style={{ fontSize: '0.75rem' }}>{s.notes}</div>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      {!open && !live && (
        <button className="btn small" style={{ justifySelf: 'start' }} onClick={onOpen}><PlusIcon />{cardio ? 'Add session' : 'Add set'}</button>
      )}
    </section>
  );
}

// During a live workout its two buttons sit in a bar pinned above the tab bar, so they're always in reach.
function AddExerciseSheet({ workoutId, docked, onAdded }: { workoutId: number; docked: boolean; onAdded: (exerciseId: number) => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const navigate = useNavigate();
  const [machines, setMachines] = useState<Machine[]>([]);
  const [names, setNames] = useState<string[]>([]);
  const [name, setName] = useState('');
  const [tab, setTab] = useState<Tab>('weights');
  const [sub, setSub] = useState<Sub>('machines');
  const dir = useTravel(listPosition(tab, sub));

  function open() {
    dialog.current?.showModal();
    api<Machine[]>('/api/machines').then(setMachines).catch(() => {});
    api<string[]>('/api/exercise-names').then(setNames).catch(() => {});
  }
  async function add(body: { machine_id?: number; name?: string; kind?: string }) {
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
    add(machine ? { machine_id: machine.id } : { name: n, kind: tab === 'cardio' ? 'cardio' : 'strength' });
  }

  return (
    <>
      <div className={docked ? 'row workout-dock' : 'row'}>
        <button className="btn primary grow" onClick={() => navigate(`/scan?workout=${workoutId}`)}><ScanIcon />Scan machine</button>
        <button className="btn grow" onClick={open}><PlusIcon />Add exercise</button>
      </div>
      <dialog ref={dialog} className="sheet" onClick={(e) => e.target === dialog.current && dialog.current?.close()}>
        <div className="stack">
          <div className="spread">
            <h2>Add exercise</h2>
            <button className="btn small" onClick={() => dialog.current?.close()}>Close</button>
          </div>
          <Switch label="Exercise type" block value={tab} onChange={setTab} options={TAB_OPTIONS} />
          {tab === 'weights' && <Switch label="Equipment" block size="sm" value={sub} onChange={setSub} options={SUB_OPTIONS} />}
          <form className="row" onSubmit={submit}>
            <input className="input grow" list="exercise-names" placeholder={tab === 'cardio' ? 'e.g. Outdoor run' : 'Exercise name, e.g. Dumbbell curl'} value={name}
              onChange={(e) => setName(e.target.value)} />
            <datalist id="exercise-names">{names.map((n) => <option key={n} value={n} />)}</datalist>
            <button className="btn primary">Add</button>
          </form>

          <span className="label">{tab === 'cardio' ? 'Cardio machines' : sub === 'free' ? 'Free-weight exercises' : 'Machines'}</span>
          <ul key={`${tab}-${sub}`} className="card flush list switch-panel" style={{ maxHeight: '45dvh', overflowY: 'auto', '--dir': dir } as React.CSSProperties}>
            {machines.filter((m) => inTab(m, tab, sub)).map((m) => (
              <li key={m.id}>
                <button className="list-item" style={{ all: 'unset', boxSizing: 'border-box', display: 'flex', width: '100%', minHeight: 56, padding: '10px 16px', cursor: 'pointer' }}
                  onClick={() => add({ machine_id: m.id })}>
                  <MachineIcon machine={m} size="sm" />
                  <div className="grow" style={{ marginLeft: 12 }}>
                    <div style={{ fontWeight: 500 }}>{m.name}</div>
                    <div className="muted" style={{ fontSize: '0.8125rem' }}>{m.muscles}</div>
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

function DetailsSheet({ workout, onSave }: { workout: Workout; onSave: (body: Record<string, unknown>) => Promise<void> }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [name, setName] = useState('');
  const [start, setStart] = useState('');
  const [finish, setFinish] = useState('');
  const [notes, setNotes] = useState('');
  const [error, setError] = useState<string | null>(null);

  function open() {
    setName(workout.name);
    setStart(toLocalInput(workout.started_at));
    setFinish(workout.finished_at ? toLocalInput(workout.finished_at) : '');
    setNotes(workout.notes ?? '');
    setError(null);
    dialog.current?.showModal();
  }
  async function submit(e: FormEvent) {
    e.preventDefault();
    try {
      await onSave({
        name, notes,
        started_at: fromLocalInput(start),
        ...(finish ? { finished_at: fromLocalInput(finish) } : {}),
      });
      dialog.current?.close();
    } catch (err) {
      setError((err as Error).message);
    }
  }

  return (
    <>
      <button className="icon-btn" onClick={open} aria-label="Edit name, date and time" style={{ marginRight: -12 }}><EditIcon /></button>
      <dialog ref={dialog} className="sheet" onClick={(e) => e.target === dialog.current && dialog.current?.close()}>
        <form className="stack" onSubmit={submit}>
          <div className="spread">
            <h2>Workout details</h2>
            <button type="button" className="btn small" onClick={() => dialog.current?.close()}>Close</button>
          </div>
          <label className="field">
            <span>Name</span>
            <input className="input" value={name} onChange={(e) => setName(e.target.value)} required />
          </label>
          <label className="field">
            <span>Started</span>
            <input className="input" type="datetime-local" value={start} max={toLocalInput(new Date())}
              onChange={(e) => setStart(e.target.value)} required />
          </label>
          {workout.finished_at && (
            <label className="field">
              <span>Finished</span>
              <input className="input" type="datetime-local" value={finish} min={start} max={toLocalInput(new Date())}
                onChange={(e) => setFinish(e.target.value)} required />
            </label>
          )}
          <label className="field">
            <span>Notes</span>
            <textarea className="input" value={notes} onChange={(e) => setNotes(e.target.value)} style={{ minHeight: 72 }} />
          </label>
          {error && <p className="error" role="alert">{error}</p>}
          <button className="btn primary block">Save</button>
        </form>
      </dialog>
    </>
  );
}

function CelebrationSheet({ records, onClose }: { records: Exercise[]; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (dialog.current?.open) return; // StrictMode runs effects twice in development
    dialog.current?.showModal();
    celebrate();
  }, []);
  return (
    <dialog ref={dialog} className="sheet celebration-sheet" onClose={onClose}>
      <ShineBorder className="celebration">
        <span className="label">Workout finished</span>
        <h2>{records.length === 1 ? 'New personal best!' : `${records.length} new personal bests!`}</h2>
        <ul className="list">
          {records.map((e) => {
            const pb = e.sets.find((s) => s.id === e.pb_set_id)!;
            return (
              <li key={e.id} className="spread" style={{ padding: '10px 0' }}>
                <div>
                  <div style={{ fontWeight: 500 }}>{e.name}</div>
                  {e.previous_best && <div className="muted" style={{ fontSize: '0.8125rem' }}>
                    Was {formatWeight(e.previous_best.weight, e.previous_best.unit)} × {e.previous_best.reps}
                  </div>}
                </div>
                <span className="mono" style={{ fontWeight: 500 }}>{formatWeight(pb.weight, pb.unit)} × {pb.reps}</span>
              </li>
            );
          })}
        </ul>
        <button className="btn primary block" onClick={() => dialog.current?.close()}>Nice</button>
      </ShineBorder>
    </dialog>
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
  const [toast, setToast] = useState<string | null>(null);
  const [celebrating, setCelebrating] = useState<Exercise[] | null>(null);
  const pbIds = useRef<Map<number, number | null> | null>(null);

  // Tell the user straight away when a set they just logged beats their previous best.
  const show = useCallback((w: Workout) => {
    const before = pbIds.current;
    pbIds.current = new Map(w.exercises.map((e) => [e.id, e.pb_set_id]));
    setWorkout(w);
    if (!before) return;
    const fresh = w.exercises.find((e) => e.pb_set_id && before.has(e.id) && before.get(e.id) !== e.pb_set_id);
    if (fresh) {
      const set = fresh.sets.find((s) => s.id === fresh.pb_set_id)!;
      setToast(`New PB on ${fresh.name}: ${formatWeight(set.weight, set.unit)} × ${set.reps}`);
      setTimeout(() => setToast(null), 3500);
    }
  }, []);

  const load = useCallback(async () => {
    try { show(await api<Workout>(`/api/workouts/${id}`)); } catch (e) { setError((e as Error).message); }
  }, [id, show]);
  useEffect(() => { load(); }, [load]);

  // Keep the phone's workout notification in step with a live workout: its exercise and last set. (Viewing an old,
  // finished workout leaves it alone; finishing this one removes it.)
  useEffect(() => {
    if (!workout || workout.finished_at) return;
    syncWorkoutNotification(workout, user.unit, openId ?? workout.exercises[workout.exercises.length - 1]?.id ?? null);
  }, [workout, openId, user.unit]);

  // Sets logged from the notification: reload when it says so, and whenever the app comes back to the front.
  useEffect(() => {
    const reload = () => { if (!document.hidden) load(); };
    window.addEventListener(NATIVE_SET_LOGGED, reload);
    document.addEventListener('visibilitychange', reload);
    return () => {
      window.removeEventListener(NATIVE_SET_LOGGED, reload);
      document.removeEventListener('visibilitychange', reload);
    };
  }, [load]);

  // Bring the open exercise to the top: when the page loads, an exercise is added, or another one is opened.
  useEffect(() => {
    if (!workout || !openId) return;
    document.getElementById(`exercise-${openId}`)?.scrollIntoView({ block: 'start', behavior: 'smooth' });
  }, [workout?.exercises.length, openId]);

  async function update(body: Record<string, unknown>) {
    show(await api<Workout>(`/api/workouts/${id}`, { method: 'PATCH', body }));
  }
  // At the end of the workout, celebrate every exercise where a PB was set.
  async function finish() {
    const w = await api<Workout>(`/api/workouts/${id}`, { method: 'PATCH', body: { finished: true } });
    clearWorkoutNotification();
    show(w);
    const records = w.exercises.filter((e) => e.pb_set_id);
    if (records.length) setCelebrating(records);
  }
  async function remove() {
    if (!confirm('Delete this workout and all its sets?')) return;
    await api(`/api/workouts/${id}`, { method: 'DELETE' });
    if (workout && !workout.finished_at) clearWorkoutNotification();
    navigate('/', { replace: true });
  }

  if (error) return (<><Header title="Workout" back /><main className="page"><p className="error">{error}</p></main></>);
  if (!workout) return <Header title="" back />;

  const live = !workout.finished_at;
  const allSets = workout.exercises.flatMap((e) => e.sets);
  const open = openId ?? (live ? workout.exercises[workout.exercises.length - 1]?.id : null);

  return (
    <>
      <Header title={workout.name} back actions={<DetailsSheet workout={workout} onSave={update} />} />
      <main className={live ? 'page with-dock' : 'page'}>
        <div className="stack" style={{ gap: 6 }}>
          {live ? <span className="badge live" style={{ justifySelf: 'start' }}><span className="lamp" />In progress</span>
            : <span className="label">{formatDate(workout.started_at)} · {formatTime(workout.started_at)}</span>}
          <h1>{workout.name}</h1>
          <span className="muted mono" style={{ fontSize: '0.8125rem' }}>
            {formatDuration(workout.started_at, workout.finished_at)} · {allSets.length} sets · {Math.round(volume(allSets, user.unit)).toLocaleString('en-GB')} {user.unit} volume
          </span>
        </div>

        {workout.exercises.length === 0 && (
          <div className="card empty"><p>No exercises yet. Scan a machine's QR code or add one from the list.</p></div>
        )}

        {workout.exercises.map((e) => (
          <ExerciseCard key={e.id} exercise={e} workoutId={workout.id} open={open === e.id} live={live}
            onOpen={() => setOpenId(e.id)} onChange={load} />
        ))}

        <AddExerciseSheet workoutId={workout.id} docked={live} onAdded={async (exId) => { setOpenId(exId); await load(); }} />
        {live ? (
          <>
            <button className="btn large block" onClick={finish} disabled={allSets.length === 0}>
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
      <Toast message={toast} />
      {celebrating && <CelebrationSheet records={celebrating} onClose={() => setCelebrating(null)} />}
    </>
  );
}
