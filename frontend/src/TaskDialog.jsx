import { useState } from 'react';
import { api } from './api.js';
import { Dialog, ErrorMessage } from './ui.jsx';

function localInputValue(iso) {
  if (!iso) return '';
  const date = new Date(iso);
  return new Date(date.valueOf() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}

export function TaskDialog({ mode, task, onClose, onSaved, onExpired }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const deleting = mode === 'delete';

  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      if (deleting) {
        await api(`/tasks/${task.id}`, { method: 'DELETE' });
      } else {
        const body = Object.fromEntries(new FormData(event.currentTarget));
        body.dueAt = new Date(body.dueAt).toISOString();
        await api(task ? `/tasks/${task.id}` : '/tasks', { method: task ? 'PATCH' : 'POST', body });
      }
      onSaved(deleting ? 'Task deleted.' : task ? 'Task updated.' : 'Task created.', mode);
    } catch (problem) {
      if (problem.status === 401) onExpired();
      else setError(problem.message);
    } finally {
      setBusy(false);
    }
  }

  return <Dialog title={deleting ? 'Delete task?' : task ? 'Edit task' : 'New task'} onClose={() => !busy && onClose()}>
    <ErrorMessage>{error}</ErrorMessage>
    <form className="form-stack" onSubmit={submit}>
      {deleting ? <p className="delete-copy">“{task.title}” will be permanently deleted.</p> : <>
        <label>Title<input name="title" placeholder="What needs to be done?" defaultValue={task?.title} maxLength={120} required /></label>
        <label>Description<textarea name="description" placeholder="Add a few details (optional)" defaultValue={task?.description} maxLength={2000} rows={4} /></label>
        <div className="form-columns">
          <label>Priority<select name="priority" defaultValue={task?.priority || 'medium'}>
            <option value="low">Low</option><option value="medium">Medium</option><option value="high">High</option>
          </select></label>
          <label>Due date &amp; time<input name="dueAt" type="datetime-local" defaultValue={localInputValue(task?.dueAt)} required /></label>
        </div>
      </>}
      <div className="dialog-actions">
        <button type="button" className="button secondary" disabled={busy} onClick={onClose}>Cancel</button>
        <button type="submit" className={`button ${deleting ? 'danger' : 'primary'}`} disabled={busy}>
          {busy ? 'Please wait…' : deleting ? 'Delete task' : task ? 'Save changes' : 'Create task'}
        </button>
      </div>
    </form>
  </Dialog>;
}
