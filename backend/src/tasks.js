import { Router } from 'express';
import { ObjectId } from 'mongodb';
import { z } from 'zod';
import { HttpError, validate } from './http.js';

const priorityField = z.enum(['low', 'medium', 'high']);
const taskSchema = z.strictObject({
  title: z.string().trim().min(1, 'Enter a task title.').max(120),
  description: z.string().trim().max(2000),
  priority: priorityField,
  dueAt: z.iso.datetime({ offset: true }).transform((value) => new Date(value)),
});
const listSchema = z.object({
  status: z.enum(['all', 'pending', 'completed', 'overdue', 'upcoming']).default('all'),
  priority: priorityField.optional(),
  q: z.string().trim().max(120).default(''),
  page: z.coerce.number().int().min(1).max(100000).default(1),
});
const completionSchema = z.strictObject({ completed: z.boolean() });
const pageSize = 10;

const taskView = ({ _id, title, description, priority, dueAt, completedAt }) =>
  ({ id: _id.toString(), title, description, priority, dueAt, completedAt });

function taskKey(req) {
  if (!/^[a-fA-F0-9]{24}$/.test(req.params.id)) throw new HttpError(404, 'Task not found.');
  return { _id: new ObjectId(req.params.id), ownerId: req.user._id };
}

export function taskRoutes(database, authenticate) {
  const router = Router();
  const tasks = database.collection('tasks');
  router.use(authenticate);

  router.get('/', async (req, res) => {
    const { status, priority, q, page } = validate(listSchema, req.query);
    const owner = { ownerId: req.user._id };
    const now = new Date();
    const statuses = {
      all: {},
      pending: { completedAt: null },
      completed: { completedAt: { $ne: null } },
      overdue: { completedAt: null, dueAt: { $lt: now } },
      upcoming: { completedAt: null, dueAt: { $gte: now } },
    };
    const filter = { ...owner, ...statuses[status] };
    if (priority) filter.priority = priority;
    if (q) {
      const literal = q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      filter.$or = [{ title: { $regex: literal, $options: 'i' } }, { description: { $regex: literal, $options: 'i' } }];
    }
    const [total, counts] = await Promise.all([
      tasks.countDocuments(filter),
      Promise.all(Object.entries(statuses).map(async ([key, condition]) =>
        [key, await tasks.countDocuments({ ...owner, ...condition })])),
    ]);
    const pages = Math.max(1, Math.ceil(total / pageSize));
    const currentPage = Math.min(page, pages);
    const items = await tasks.find(filter).sort({ dueAt: 1, _id: 1 })
      .skip((currentPage - 1) * pageSize).limit(pageSize).toArray();
    res.json({ tasks: items.map(taskView), counts: Object.fromEntries(counts), total, page: currentPage, pages });
  });

  router.post('/', async (req, res) => {
    const details = validate(taskSchema, req.body);
    const task = { ...details, ownerId: req.user._id, completedAt: null };
    const result = await tasks.insertOne(task);
    res.status(201).json({ task: taskView({ ...task, _id: result.insertedId }) });
  });

  router.get('/:id', async (req, res) => {
    const task = await tasks.findOne(taskKey(req));
    if (!task) throw new HttpError(404, 'Task not found.');
    res.json({ task: taskView(task) });
  });

  router.patch('/:id', async (req, res) => {
    const key = taskKey(req);
    const details = validate(taskSchema, req.body);
    const task = await tasks.findOneAndUpdate(key, { $set: details }, { returnDocument: 'after' });
    if (!task) throw new HttpError(404, 'Task not found.');
    res.json({ task: taskView(task) });
  });

  router.patch('/:id/completion', async (req, res) => {
    const key = taskKey(req);
    const { completed } = validate(completionSchema, req.body);
    const task = await tasks.findOneAndUpdate(key, [
      { $set: { completedAt: completed ? { $ifNull: ['$completedAt', '$$NOW'] } : null } },
    ], { returnDocument: 'after' });
    if (!task) throw new HttpError(404, 'Task not found.');
    res.json({ task: taskView(task) });
  });

  router.delete('/:id', async (req, res) => {
    const { deletedCount } = await tasks.deleteOne(taskKey(req));
    if (!deletedCount) throw new HttpError(404, 'Task not found.');
    res.sendStatus(204);
  });

  return router;
}
