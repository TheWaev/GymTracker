import { useEffect, useState, type FormEvent } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { api, type Machine } from '../api';
import { TrashIcon } from '../components/Icons';
import { Header } from '../components/Layout';

type Form = Pick<Machine, 'name' | 'brand' | 'model' | 'category' | 'muscles' | 'instructions' | 'video_url' | 'info_url' | 'weight_stack' | 'qr_value'>;

const EMPTY: Form = { name: '', brand: '', model: '', category: '', muscles: '', instructions: '', video_url: '', info_url: '', weight_stack: '', qr_value: '' };

const FIELDS: { key: keyof Form; label: string; placeholder?: string; multiline?: boolean }[] = [
  { key: 'name', label: 'Name', placeholder: 'Chest Press' },
  { key: 'brand', label: 'Brand', placeholder: 'Precor' },
  { key: 'model', label: 'Model', placeholder: 'Vitality VSL608' },
  { key: 'category', label: 'Category', placeholder: 'Legs, Chest, Back, Arms…' },
  { key: 'muscles', label: 'Muscles worked', placeholder: 'Quadriceps, Glutes' },
  { key: 'weight_stack', label: 'Weight stack', placeholder: 'e.g. 5–100 kg in 5 kg steps' },
  { key: 'instructions', label: 'Instructions (one step per line)', multiline: true },
  { key: 'video_url', label: 'Video embed URL', placeholder: 'https://fast.wistia.net/embed/iframe/…' },
  { key: 'info_url', label: 'Manufacturer page', placeholder: 'https://…' },
  { key: 'qr_value', label: 'QR code value' },
];

export function MachineEdit() {
  const { id } = useParams();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const [form, setForm] = useState<Form>({ ...EMPTY, qr_value: params.get('qr') ?? '' });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!id) return;
    api<Machine>(`/api/machines/${id}`).then((m) => {
      setForm(Object.fromEntries(Object.keys(EMPTY).map((k) => [k, m[k as keyof Form] ?? ''])) as Form);
    }).catch((e) => setError(e.message));
  }, [id]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const m = await api<Machine>(id ? `/api/machines/${id}` : '/api/machines', { method: id ? 'PATCH' : 'POST', body: form });
      navigate(`/machines/${m.id}`, { replace: true });
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }

  async function remove() {
    if (!confirm('Delete this machine for everyone? Logged sets stay in your workouts.')) return;
    await api(`/api/machines/${id}`, { method: 'DELETE' });
    navigate('/machines', { replace: true });
  }

  return (
    <>
      <Header title={id ? 'Edit machine' : 'Add machine'} back />
      <main className="page">
        <form className="stack" onSubmit={submit}>
          {FIELDS.map((f) => (
            <label key={f.key} className="field">
              <span>{f.label}</span>
              {f.multiline ? (
                <textarea className="input" value={form[f.key] ?? ''} onChange={(e) => setForm({ ...form, [f.key]: e.target.value })} />
              ) : (
                <input className="input" value={form[f.key] ?? ''} placeholder={f.placeholder} required={f.key === 'name'}
                  onChange={(e) => setForm({ ...form, [f.key]: e.target.value })} />
              )}
            </label>
          ))}
          {error && <p className="error" role="alert">{error}</p>}
          <button className="btn primary large block" disabled={busy}>{id ? 'Save changes' : 'Add machine'}</button>
          {id && <button type="button" className="btn danger block" onClick={remove}><TrashIcon />Delete machine</button>}
        </form>
      </main>
    </>
  );
}
