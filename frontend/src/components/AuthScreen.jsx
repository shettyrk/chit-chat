import { useState } from 'react';
import { useApi } from '../context/ApiContext';

export function AuthScreen() {
  const { startOtp, verifyOtp } = useApi();
  const [form, setForm] = useState({ name: '', phone: '', code: '' });
  const [otpSent, setOtpSent] = useState(false);
  const [devCode, setDevCode] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (event) => {
    event.preventDefault();
    setError('');
    setBusy(true);
    try {
      if (otpSent) {
        await verifyOtp(form.phone, form.code, form.name);
      } else {
        const result = await startOtp(form.phone);
        setForm((current) => ({ ...current, phone: result.phone || current.phone }));
        setDevCode(result.devCode || '');
        setOtpSent(true);
      }
    } catch (err) {
      setError(err?.response?.data?.message || 'Authentication failed');
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="auth-screen">
      <form className="auth-panel" onSubmit={submit}>
        <div className="brand-mark">CC</div>
        <h1>Chit Chat</h1>
        <input placeholder="Phone, e.g. +919876543210" value={form.phone} disabled={otpSent} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
        {otpSent && (
          <input placeholder="SMS code" value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value })} />
        )}
        {otpSent && (
          <input placeholder="Name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
        )}
        {devCode && <p className="dev-code">Development code: {devCode}</p>}
        {error && <p className="error">{error}</p>}
        <button className="primary" type="submit" disabled={busy}>{busy ? 'Please wait' : otpSent ? 'Verify code' : 'Send code'}</button>
        {otpSent && <button className="secondary" type="button" onClick={() => { setOtpSent(false); setDevCode(''); setForm({ ...form, code: '' }); }}>Change number</button>}
      </form>
    </main>
  );
}

