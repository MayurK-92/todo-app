import { useEffect, useState } from 'react';
import {
  ArrowDown, CalendarDays, Check, ChevronLeft, ChevronRight, CircleAlert, CircleCheck,
  ClipboardList, Clock3, LayoutList, ListFilter, LogOut, Pencil, Plus, Search, Trash2,
} from 'lucide-react';
import { api } from './api.js';
import { ProfileDialog } from './Account.jsx';
import { TaskDialog } from './TaskDialog.jsx';
import { Avatar, Brand, ErrorMessage } from './ui.jsx';

const views = [
  { key: 'all', label: 'All tasks', icon: LayoutList },
  { key: 'pending', label: 'Pending', icon: Clock3 },
  { key: 'completed', label: 'Completed', icon: CircleCheck },
  { key: 'overdue', label: 'Overdue', icon: CircleAlert },
  { key: 'upcoming', label: 'Upcoming', icon: CalendarDays },
];
const longDate = new Intl.DateTimeFormat(undefined, { weekday: 'long', month: 'long', day: 'numeric' });
const dueDate = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
const dueTime = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' });

function TaskRow({ task, busy, onToggle, onEdit, onDelete }) {
  const completed = Boolean(task.completedAt);
  const due = new Date(task.dueAt);
  const overdue = !completed && due < new Date();
  return <div className={`task-row task-grid${completed ? ' task-done' : ''}`}>
    <div className="task-main">
      <button type="button" className="check-button" aria-label={`${completed ? 'Reopen' : 'Complete'} ${task.title}`} disabled={busy} onClick={() => onToggle(task)}>
        {completed && <Check size={16} strokeWidth={2.8} />}
      </button>
      <div className="task-text">
        <button type="button" className="task-title" onClick={() => onEdit(task)} title={task.title}>{task.title}</button>
        {task.description && <p title={task.description}>{task.description}</p>}
      </div>
    </div>
    <div><span className={`priority-pill ${task.priority}`}><i></i>{task.priority}</span></div>
    <div className={`task-due${overdue ? ' is-overdue' : ''}`} title={overdue ? 'Overdue' : undefined}>
      <span>{dueDate.format(due)}</span><small>{dueTime.format(due)}</small>
    </div>
    <div className="row-actions">
      <button type="button" className="icon-button" aria-label={`Edit ${task.title}`} title="Edit task" onClick={() => onEdit(task)}><Pencil size={16} /></button>
      <button type="button" className="icon-button delete-icon" aria-label={`Delete ${task.title}`} title="Delete task" onClick={() => onDelete(task)}><Trash2 size={16} /></button>
    </div>
  </div>;
}

export function Dashboard({ user, onChangeUser, onSignOut }) {
  const [status, setStatus] = useState('all');
  const [query, setQuery] = useState('');
  const [priority, setPriority] = useState('');
  const [page, setPage] = useState(1);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [actionError, setActionError] = useState('');
  const [notice, setNotice] = useState('');
  const [dialog, setDialog] = useState(null);
  const [refresh, setRefresh] = useState(0);
  const [busyTasks, setBusyTasks] = useState([]);
  const [signingOut, setSigningOut] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    const params = new URLSearchParams({ status, q: query, page: String(page) });
    if (priority) params.set('priority', priority);
    const timer = setTimeout(() => {
      api(`/tasks?${params}`, { signal: controller.signal })
        .then((result) => {
          if (controller.signal.aborted) return;
          setData(result);
          setLoadError('');
        })
        .catch((problem) => {
          if (controller.signal.aborted) return;
          if (problem.status === 401) onSignOut();
          else setLoadError(problem.message);
        })
        .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    }, query ? 200 : 0);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [status, query, priority, page, refresh, onSignOut]);

  useEffect(() => {
    // Refresh time-based groups while the dashboard stays open.
    const timer = setInterval(() => setRefresh((value) => value + 1), 60000);
    return () => clearInterval(timer);
  }, []);

  function showLoading() {
    setLoading(true);
    setLoadError('');
  }

  function changeView(next) {
    if (next === status && page === 1) return;
    showLoading();
    setStatus(next);
    setPage(1);
  }

  function reload() {
    setLoadError('');
    setRefresh((value) => value + 1);
  }

  async function signOut() {
    setSigningOut(true);
    setActionError('');
    try {
      await api('/auth/logout', { method: 'POST' });
      onSignOut();
    } catch (problem) {
      if (problem.status === 401) onSignOut();
      else setActionError(problem.message);
    } finally {
      setSigningOut(false);
    }
  }

  async function toggle(task) {
    setBusyTasks((items) => [...items, task.id]);
    setActionError('');
    setNotice('');
    try {
      const completed = !task.completedAt;
      const { task: updated } = await api(`/tasks/${task.id}/completion`, { method: 'PATCH', body: { completed } });
      setData((result) => ({ ...result, tasks: result.tasks.map((item) => item.id === updated.id ? updated : item) }));
      setNotice(completed ? 'Task completed.' : 'Task reopened.');
      reload();
    } catch (problem) {
      if (problem.status === 401) onSignOut();
      else setActionError(problem.message);
    } finally {
      setBusyTasks((items) => items.filter((id) => id !== task.id));
    }
  }

  function saved(message, mode) {
    setDialog(null);
    setNotice(message);
    if (mode === 'create') {
      setStatus('all');
      setQuery('');
      setPriority('');
      setPage(1);
    }
    showLoading();
    reload();
  }

  const hasSearchFilters = Boolean(query.trim() || priority);
  const filtered = hasSearchFilters || status !== 'all';
  const nextPage = (value) => { showLoading(); setPage(value); };
  const newTask = () => setDialog({ mode: 'create' });

  return <>
    <header className="topbar">
      <div className="topbar-inner">
        <Brand />
        <div className="account-controls">
          <button type="button" className="account-button" onClick={() => setDialog({ mode: 'profile' })} aria-label="Account settings" title="Account settings">
            <Avatar name={user.name} /><span className="account-name">{user.name}</span>
          </button>
          <button type="button" className="button secondary logout" disabled={signingOut} onClick={signOut} aria-label={signingOut ? 'Signing out…' : 'Sign out'} title="Sign out">
            <LogOut size={17} /><span>{signingOut ? 'Signing out…' : 'Sign out'}</span>
          </button>
        </div>
      </div>
    </header>

    <main className="workspace-inner">
      <section className="welcome">
        <div className="welcome-lines" aria-hidden="true"><span></span><span></span><span></span><span></span></div>
        <div className="welcome-copy">
          <p className="today"><CalendarDays size={15} aria-hidden="true" />{longDate.format(new Date())}</p>
          <h1>My tasks</h1>
        </div>
        <button type="button" className="button primary" onClick={newTask}><Plus size={19} /> New task</button>
      </section>

      <div className="stats" role="group" aria-label="Filter by status">
        {views.map(({ key, label, icon: Icon }) => <button type="button" className={`stat-card stat-${key}`} key={key} aria-pressed={status === key} onClick={() => changeView(key)}>
          <span className="stat-icon"><Icon size={18} strokeWidth={1.9} aria-hidden="true" /></span>
          <span className="stat-label">{label}</span>
          <strong>{data?.counts[key] ?? '—'}</strong>
        </button>)}
      </div>

      <section aria-label="Task results">
        <div className="list-toolbar">
          <div className="filters">
            <label className="search-control"><Search size={17} /><input aria-label="Search tasks" placeholder="Search tasks…" maxLength={120} value={query} onChange={(event) => {
              showLoading(); setQuery(event.target.value); setPage(1);
            }} /></label>
            <label className="priority-control"><ListFilter size={17} /><select aria-label="Filter by priority" value={priority} onChange={(event) => {
              showLoading(); setPriority(event.target.value); setPage(1);
            }}>
              <option value="">All priorities</option><option value="high">High priority</option><option value="medium">Medium priority</option><option value="low">Low priority</option>
            </select></label>
          </div>
          <div className="result-count" role="status">
            {hasSearchFilters && !loading && !loadError && data?.total > 0 && `${data.total} ${data.total === 1 ? 'result' : 'results'}`}
          </div>
        </div>
        <div className="feedback" role="status">{notice}</div>
        <ErrorMessage>{actionError}</ErrorMessage>
        <div className="task-list" aria-busy={loading}>
          {loadError && !loading ? <div className="empty-state"><ErrorMessage>{loadError}</ErrorMessage><button type="button" className="button secondary" onClick={() => { showLoading(); reload(); }}>Try again</button></div>
            : loading ? <div className="empty-state" role="status">Loading tasks…</div>
              : data?.tasks.length ? <>
                <div className="task-grid table-head"><span>Task</span><span>Priority</span><span>Due date <ArrowDown size={13} /></span><span>Actions</span></div>
                {data.tasks.map((task) => <TaskRow key={task.id} task={task} busy={busyTasks.includes(task.id)}
                  onToggle={toggle} onEdit={(item) => setDialog({ mode: 'edit', task: item })} onDelete={(item) => setDialog({ mode: 'delete', task: item })} />)}
              </>
                : <div className="empty-state">
                  <span className="empty-icon"><ClipboardList size={27} strokeWidth={1.6} /></span>
                  <h3>{filtered ? 'No matching tasks' : 'No tasks yet'}</h3>
                  <p>{filtered ? 'Try a different status, priority, or search term.' : 'Use New task to add your first one.'}</p>
                </div>}
          {!loading && !loadError && data?.pages > 1 && <div className="pagination">
            <span>Page {data.page} of {data.pages}</span>
            <button type="button" className="icon-button" aria-label="Previous page" disabled={data.page === 1} onClick={() => nextPage(data.page - 1)}><ChevronLeft size={19} /></button>
            <button type="button" className="icon-button" aria-label="Next page" disabled={data.page === data.pages} onClick={() => nextPage(data.page + 1)}><ChevronRight size={19} /></button>
          </div>}
        </div>
      </section>
    </main>
    {dialog?.mode === 'profile' && <ProfileDialog user={user} onChange={onChangeUser} onClose={() => setDialog(null)} onExpired={onSignOut} />}
    {dialog && dialog.mode !== 'profile' && <TaskDialog {...dialog} onClose={() => setDialog(null)} onSaved={saved} onExpired={onSignOut} />}
  </>;
}
