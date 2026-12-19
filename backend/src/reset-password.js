import { issuePasswordReset } from './accounts.js';
import { connectDatabase } from './database.js';
import { emailField } from './http.js';

const email = emailField.safeParse(process.argv[2]);
if (!email.success || process.argv.length !== 3) {
  console.error('Usage: npm run reset-password -w backend -- you@example.com');
  process.exitCode = 1;
} else {
  try {
    const { client, database } = await connectDatabase(
      process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017',
      process.env.MONGODB_DB || 'daymark',
    );
    try {
      const code = await issuePasswordReset(database, email.data);
      if (code) {
        console.log(`Reset code (valid for 15 minutes): ${code}`);
      } else {
        console.error('No account found for that email in the configured database.');
        process.exitCode = 1;
      }
    } finally {
      await client.close();
    }
  } catch (error) {
    console.error('Could not generate a reset code. Check the MongoDB settings.', error.code || error.name);
    process.exitCode = 1;
  }
}
