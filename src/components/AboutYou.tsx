import { useEffect, useRef, useState, type FormEvent } from 'react';
import { api, type DemographicField, type DemographicValues, type Demographics } from '../api';
import { useAuth, useUser } from '../auth';
import { Link } from 'react-router-dom';

const FIELDS: DemographicField[] = ['age_band', 'region', 'gender', 'experience'];
const NONE: DemographicValues = { age_band: null, region: null, gender: null, experience: null };

// Kept short: the privacy policy explains the rest (groups of 5 or more, never sold or shared, how to clear them).
export function AboutYouExplainer() {
  return (
    <p className="muted" style={{ fontSize: '0.875rem' }}>
      Optional, and you can change or clear them any time in Settings. <Link to="/privacy">How we use them</Link>
    </p>
  );
}

/** The four optional questions. Each one can be left as "Prefer not to say". */
function useDemographics() {
  const [data, setData] = useState<Demographics | null>(null);
  const [values, setValues] = useState<DemographicValues>(NONE);
  const [saved, setSaved] = useState<DemographicValues>(NONE);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    api<Demographics>('/api/me/demographics')
      .then((d) => { setData(d); setValues(d.values); setSaved(d.values); })
      .catch((e) => setError((e as Error).message));
  }, []);
  return { data, values, setValues, saved, setSaved, error, setError };
}

function Questions({ data, values, onChange }: {
  data: Demographics; values: DemographicValues; onChange: (v: DemographicValues) => void;
}) {
  return (
    <>
      {FIELDS.map((f) => (
        <label key={f} className="field">
          <span>{data.options[f].label}</span>
          <select className="input" value={values[f] ?? ''} onChange={(e) => onChange({ ...values, [f]: e.target.value || null })}>
            <option value="">Prefer not to say</option>
            {data.options[f].options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
        </label>
      ))}
    </>
  );
}

async function saveAnswers(values: DemographicValues) {
  return api<Demographics>('/api/me/demographics', { method: 'PUT', body: values });
}

/** The "About you" card in Settings. */
export function AboutYouCard() {
  const user = useUser();
  const { setUser } = useAuth();
  const { data, values, setValues, saved, setSaved, error, setError } = useDemographics();
  const [message, setMessage] = useState<string | null>(null);

  async function save(next: DemographicValues, done: string) {
    setError(null);
    setMessage(null);
    try {
      const result = await saveAnswers(next);
      setValues(result.values);
      setSaved(result.values);
      setUser({ ...user, demographics_asked: true });
      setMessage(done);
    } catch (e) {
      setError((e as Error).message);
    }
  }

  const unchanged = FIELDS.every((f) => values[f] === saved[f]);
  const anyAnswer = FIELDS.some((f) => saved[f] !== null);

  return (
    <form className="card stack" onSubmit={(e: FormEvent) => { e.preventDefault(); save(values, 'Answers saved.'); }}>
      <h3>About you</h3>
      <AboutYouExplainer />
      {data && <Questions data={data} values={values} onChange={(v) => { setValues(v); setMessage(null); }} />}
      {error && <p className="error" role="alert">{error}</p>}
      {message && <p className="muted" role="status">{message}</p>}
      {data && (
        <div className="row wrap">
          <button className="btn" disabled={unchanged}>Save answers</button>
          {anyAnswer && <button type="button" className="btn danger" onClick={() => save(NONE, 'Your answers have been cleared.')}>Clear my answers</button>}
        </div>
      )}
    </form>
  );
}

/** Asks the optional questions once, after sign-up. Skipping counts as asked, so it doesn't come back. */
export function AboutYouPrompt() {
  const user = useUser();
  const { setUser } = useAuth();
  const dialog = useRef<HTMLDialogElement>(null);
  const done = useRef(false);
  const { data, values, setValues, error, setError } = useDemographics();

  useEffect(() => { if (data && !data.asked) dialog.current?.showModal(); }, [data]);

  async function finish(answers: DemographicValues) {
    setError(null);
    try {
      await saveAnswers(answers);
      done.current = true;
      setUser({ ...user, demographics_asked: true });
      dialog.current?.close();
    } catch (e) {
      setError((e as Error).message);
    }
  }

  return (
    <dialog ref={dialog} className="sheet" onClose={() => { if (!done.current) finish(NONE); }}
      onClick={(e) => e.target === dialog.current && dialog.current?.close()}>
      {data && (
        <form className="stack" onSubmit={(e) => { e.preventDefault(); finish(values); }}>
          <h2>A bit about you</h2>
          <AboutYouExplainer />
          <Questions data={data} values={values} onChange={setValues} />
          {error && <p className="error" role="alert">{error}</p>}
          <button className="btn primary block">Save</button>
          <button type="button" className="btn block" onClick={() => finish(NONE)}>Not now</button>
        </form>
      )}
    </dialog>
  );
}
