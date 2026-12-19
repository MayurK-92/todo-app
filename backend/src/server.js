import { createApp } from './app.js';
import { connectDatabase } from './database.js';

const port = Number(process.env.PORT || 4000);
try {
  const { client, database } = await connectDatabase(
    process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017',
    process.env.MONGODB_DB || 'daymark',
  );
  const server = createApp(database, { secureCookies: process.env.NODE_ENV === 'production' })
    .listen(port, () => console.log(`Todo App is listening on http://localhost:${port}`));
  server.once('error', async (error) => {
    console.error('Could not start the HTTP server:', error.code || error.name);
    await client.close();
    process.exitCode = 1;
  });
  for (const signal of ['SIGINT', 'SIGTERM']) {
    process.once(signal, () => server.close(() => void client.close()));
  }
} catch (error) {
  console.error('Could not connect to MongoDB. Check MONGODB_URI and that MongoDB is running.', error.code || error.name);
  process.exitCode = 1;
}
