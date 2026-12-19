import { MongoClient } from 'mongodb';

export async function connectDatabase(uri, name) {
  const client = new MongoClient(uri, { serverSelectionTimeoutMS: 5000 });
  try {
    await client.connect();
    const database = client.db(name);
    await Promise.all([
      database.collection('users').createIndex({ email: 1 }, { unique: true }),
      database.collection('sessions').createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }),
      database.collection('tasks').createIndex({ ownerId: 1, dueAt: 1, _id: 1 }),
    ]);
    return { client, database };
  } catch (error) {
    await client.close();
    throw error;
  }
}
