import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import test from 'node:test';
import { issuePasswordReset } from '../src/accounts.js';
import { createApp } from '../src/app.js';
import { connectDatabase } from '../src/database.js';

test('Todo App API keeps tasks private and supports the account and task lifecycle', async (t) => {
  const { database, client } = await connectDatabase(
    process.env.TEST_MONGODB_URI || process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017',
    `daymark_test_${randomUUID().replaceAll('-', '')}`,
  );
  const server = createApp(database).listen(0, '127.0.0.1');
  t.after(async () => {
    await new Promise((resolve) => server.close(resolve));
    try {
      await database.dropDatabase();
    } finally {
      await client.close();
    }
  });
  await once(server, 'listening');
  const base = `http://127.0.0.1:${server.address().port}/api`;

  async function request(path, status, { method = 'GET', cookie, body, mutationHeader = true } = {}) {
    const response = await fetch(base + path, {
      method,
      headers: {
        ...(cookie && { Cookie: cookie }),
        ...(mutationHeader && { 'X-Daymark-Request': '1' }),
        ...(body && { 'Content-Type': 'application/json' }),
      },
      body: body && JSON.stringify(body),
    });
    const payload = response.status === 204 ? null : await response.json();
    assert.equal(response.status, status, JSON.stringify(payload));
    return { payload, setCookie: response.headers.get('set-cookie') };
  }

  const password = 'long-example-password';
  const alice = { name: 'Alice Example', email: 'alice@example.test', password };
  const bob = { name: 'Bob Example', email: 'bob@example.test', password };
  const register = (body, status = 201) => request('/auth/register', status, { method: 'POST', body });
  const login = (email, password, status = 200) => request('/auth/login', status, { method: 'POST', body: { email, password } });

  const registration = await register(alice);
  assert.match(registration.setCookie, /HttpOnly/);
  assert.match(registration.setCookie, /SameSite=Strict/);
  assert.deepEqual(Object.keys(registration.payload.user).sort(), ['email', 'id', 'name']);
  const aliceCookie = registration.setCookie.split(';')[0];
  const bobCookie = (await register(bob)).setCookie.split(';')[0];
  assert.deepEqual((await request('/auth/session', 200)).payload, { user: null });
  assert.deepEqual((await request('/auth/session', 200, { cookie: aliceCookie })).payload.user, registration.payload.user);
  await request('/profile', 401);
  await register({ ...alice, email: alice.email.toUpperCase() }, 409);
  await request('/tasks', 401);
  await request('/auth/logout', 403, { cookie: aliceCookie, method: 'POST', mutationHeader: false });

  const future = { title: 'Plan [trip]', description: 'Book a train', priority: 'high', dueAt: new Date(Date.now() + 86400000).toISOString() };
  const past = { ...future, title: 'Return book', priority: 'low', dueAt: new Date(Date.now() - 86400000).toISOString() };
  const create = (cookie, body, status = 201) => request('/tasks', status, { cookie, body, method: 'POST' });
  const firstTask = (await create(aliceCookie, future)).payload.task;
  const pastTask = (await create(aliceCookie, past)).payload.task;
  const bobTask = (await create(bobCookie, { ...future, title: 'Bob’s private task' })).payload.task;
  assert.equal(firstTask.ownerId, undefined);
  await create(bobCookie, { ...future, ownerId: registration.payload.user.id }, 400);
  await create(aliceCookie, { ...future, dueAt: 'tomorrow' }, 400);

  const taskPath = `/tasks/${firstTask.id}`;
  await request(taskPath, 404, { cookie: bobCookie });
  await request(taskPath, 404, { cookie: bobCookie, method: 'PATCH', body: future });
  await request(`${taskPath}/completion`, 404, { cookie: bobCookie, method: 'PATCH', body: { completed: true } });
  await request(taskPath, 404, { cookie: bobCookie, method: 'DELETE' });
  await request(taskPath, 400, { cookie: aliceCookie, method: 'PATCH', body: { ...future, ownerId: 'someone-else' } });
  await request(`/tasks/${bobTask.id}`, 404, { cookie: aliceCookie });
  const bobList = await request('/tasks?q=trip', 200, { cookie: bobCookie });
  assert.equal(bobList.payload.total, 0);
  assert.equal(bobList.payload.counts.all, 1);

  const overview = await request('/tasks', 200, { cookie: aliceCookie });
  assert.deepEqual(overview.payload.counts, { all: 2, pending: 2, completed: 0, overdue: 1, upcoming: 1 });
  assert.deepEqual(overview.payload.tasks.map((task) => task.id), [pastTask.id, firstTask.id]);
  const filtered = await request('/tasks?status=upcoming&priority=high&q=%5Btrip%5D', 200, { cookie: aliceCookie });
  assert.deepEqual(filtered.payload.tasks.map((task) => task.id), [firstTask.id]);
  const descriptionSearch = await request('/tasks?q=train', 200, { cookie: aliceCookie });
  assert.equal(descriptionSearch.payload.total, 2);

  const edit = await request(taskPath, 200, { cookie: aliceCookie, method: 'PATCH', body: { ...future, title: 'Updated plan' } });
  assert.equal(edit.payload.task.title, 'Updated plan');
  const read = await request(taskPath, 200, { cookie: aliceCookie });
  assert.equal(read.payload.task.title, 'Updated plan');
  const complete = (completed) => request(`${taskPath}/completion`, 200, { cookie: aliceCookie, method: 'PATCH', body: { completed } });
  const completed = await complete(true);
  assert.ok(completed.payload.task.completedAt);
  assert.equal((await complete(true)).payload.task.completedAt, completed.payload.task.completedAt);
  const completedList = await request('/tasks?status=completed', 200, { cookie: aliceCookie });
  assert.equal(completedList.payload.total, 1);
  assert.equal((await complete(false)).payload.task.completedAt, null);
  await request(taskPath, 204, { cookie: aliceCookie, method: 'DELETE' });
  await request(taskPath, 404, { cookie: aliceCookie });

  const otherAliceCookie = (await login(alice.email, password)).setCookie.split(';')[0];
  await request('/profile', 409, { cookie: aliceCookie, method: 'PATCH', body: { name: alice.name, email: bob.email } });
  const profile = { name: 'Alice Updated', email: 'updated@example.test' };
  await request('/profile', 200, { cookie: aliceCookie, method: 'PATCH', body: profile });
  assert.equal((await request('/profile', 200, { cookie: aliceCookie })).payload.user.name, profile.name);
  await login(alice.email, password, 401);

  const changePassword = (currentPassword, status) => request('/profile/password', status, {
    cookie: aliceCookie, method: 'PUT', body: { currentPassword, newPassword: 'different-long-password' },
  });
  await changePassword('incorrect-password', 400);
  const updatedCookie = (await changePassword(password, 204)).setCookie.split(';')[0];
  await request('/profile', 401, { cookie: aliceCookie });
  await request('/profile', 401, { cookie: otherAliceCookie });
  await login(profile.email, password, 401);
  await login(profile.email, 'different-long-password');
  await request('/profile', 200, { cookie: updatedCookie });
  await request('/auth/logout', 204, { cookie: updatedCookie, method: 'POST' });
  assert.deepEqual((await request('/auth/session', 200, { cookie: updatedCookie })).payload, { user: null });
  await request('/tasks', 401, { cookie: updatedCookie });
  await request('/tasks', 200, { cookie: bobCookie });

  const newPassword = 'new-recovery-password';
  const reset = (email, code, status) => request('/auth/reset-password', status, {
    method: 'POST', body: { email, code, newPassword },
  });
  assert.equal(await issuePasswordReset(database, 'unknown@example.test'), null);
  const expiredCode = await issuePasswordReset(database, bob.email);
  await database.collection('users').updateOne({ email: bob.email }, {
    $set: { 'passwordReset.expiresAt': new Date(0) },
  });
  await reset(bob.email, expiredCode, 400);
  const previousCode = await issuePasswordReset(database, bob.email);
  const code = await issuePasswordReset(database, bob.email.toUpperCase());
  await reset(bob.email, previousCode, 400);
  await reset(profile.email, code, 400);
  await reset(bob.email, code, 204);
  await reset(bob.email, code, 400);
  await request('/tasks', 401, { cookie: bobCookie });
  await login(bob.email, password, 401);
  const recoveredCookie = (await login(bob.email, newPassword)).setCookie.split(';')[0];
  assert.deepEqual((await request('/tasks', 200, { cookie: recoveredCookie })).payload.tasks.map((task) => task.id), [bobTask.id]);
});
