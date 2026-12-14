import { useState } from 'react';
import { ApiError } from '@chitchat/api-client';

import { useSession } from '../../providers/SessionProvider';

/**
 * Phone + OTP sign-in.
 *
 * With `OTP_RETURN_CODE=true` (development, and production until an SMS
 * provider is configured) the server returns the code and it is shown here;
 * otherwise that field is null and the code arrives by SMS.
 */
export function AuthScreen() {
  const { api, signIn } = useSession();
  const [phone, setPhone] = useState('');
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [otpSent, setOtpSent] = useState(false);
  const [devCode, setDevCode] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError('');
    setBusy(true);
    try {
      if (otpSent) {
        const session = await api.verifyOtp({ phone, code, name: name || undefined });
        signIn(session);
      } else {
        const result = await api.startOtp(phone);
        // The server normalises to E.164; adopt its version.
        setPhone(result.phone);
        setDevCode(result.devCode);
        setOtpSent(true);
      }
    } catch (authError) {
      setError(
        authError instanceof ApiError
          ? authError.message
          : 'Authentication failed. Check the number and try again.',
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="auth-screen">
      <form className="auth-panel" onSubmit={submit}>
        <div className="brand-mark">CC</div>
        <h1>Chit Chat</h1>
        <p className="auth-subtitle">Messaging and calls</p>

        <input
          placeholder="Phone, e.g. +919876543210"
          value={phone}
          disabled={otpSent}
          autoComplete="tel"
          inputMode="tel"
          onChange={(event) => setPhone(event.target.value)}
        />

        {otpSent && (
          <>
            <input
              placeholder="SMS code"
              value={code}
              autoComplete="one-time-code"
              inputMode="numeric"
              onChange={(event) => setCode(event.target.value)}
            />
            <input
              placeholder="Your name"
              value={name}
              autoComplete="name"
              onChange={(event) => setName(event.target.value)}
            />
          </>
        )}

        {devCode && <p className="dev-code">Your login code: {devCode}</p>}
        {error && <p className="error">{error}</p>}

        <button className="primary" type="submit" disabled={busy}>
          {busy ? 'Please wait…' : otpSent ? 'Verify code' : 'Send code'}
        </button>

        {otpSent && (
          <button
            className="link-button"
            type="button"
            onClick={() => {
              setOtpSent(false);
              setCode('');
              setDevCode(null);
              setError('');
            }}
          >
            Use a different number
          </button>
        )}
      </form>
    </main>
  );
}
