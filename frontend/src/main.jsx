import { useCallback, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { api } from './api.js';
import { AuthScreen } from './Account.jsx';
import { Dashboard } from './Dashboard.jsx';
import { Brand, ErrorMessage } from './ui.jsx';
import './styles.css';

function App() {
  const [user, setUser] = useState(null);
  const [checking, setChecking] = useState(true);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const signOut = useCallback(() => setUser(null), []);

  useEffect(() => {
    const controller = new AbortController();
    api('/auth/session', { signal: controller.signal })
      .then(({ user: account }) => { if (!controller.signal.aborted) setUser(account); })
      .catch((problem) => {
        if (!controller.signal.aborted) setError(problem.message);
      })
      .finally(() => { if (!controller.signal.aborted) setChecking(false); });
    return () => controller.abort();
  }, [attempt]);

  if (checking || error) return <main className="startup">
    <Brand />
    {checking ? <p role="status">Loading Todo App…</p> : <>
      <ErrorMessage>{error}</ErrorMessage>
      <button type="button" className="button primary" onClick={() => {
        setChecking(true); setError(''); setAttempt((value) => value + 1);
      }}>Try again</button>
    </>}
  </main>;

  return user ? <Dashboard key={user.id} user={user} onChangeUser={setUser} onSignOut={signOut} /> : <AuthScreen onSignIn={setUser} />;
}

createRoot(document.getElementById('root')).render(<App />);
