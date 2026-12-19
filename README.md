# Todo App

Todo App is a private task manager for multiple users. Create an account, set deadlines and priorities, and see what’s pending, overdue, upcoming, or complete. Each account has its own task list; there are no administrators, shared tasks, or task assignments.

## Features

- Register, sign in, sign out, and return to an existing session.
- [Reset a forgotten password](#reset-a-forgotten-password) with a one-time code.
- Create, view, edit, complete, reopen, and delete tasks. Each task has a title, an optional description, a priority, and a required due date and time.
- Search task titles and descriptions and filter by status or priority. Tasks are ordered by due date, earliest first. Pending includes all incomplete tasks; overdue and upcoming divide pending tasks by whether their deadline has passed.
- Update your name and email address, or change your password. Changing your password signs out sessions using the previous password.

## Stack

| Layer | Technology |
| --- | --- |
| Frontend | React, Vite, CSS, Lucide icons |
| Backend | Node.js, Express, Zod |
| Database | MongoDB with the official Node.js driver |

## Local setup

1. Install **Node.js 22 or newer** (22.10+ recommended) and npm. Start a local MongoDB server or use a MongoDB Atlas connection string. For Atlas, your database user needs read/write permissions to the configured database, and Atlas must allow your network to connect.
2. Install dependencies from the repository root:

   ```sh
   npm ci
   ```

3. Copy [backend/.env.example](backend/.env.example) to `backend/.env` and edit it if needed:

   ```powershell
   Copy-Item backend/.env.example backend/.env
   ```

   On macOS or Linux, run `cp backend/.env.example backend/.env`. Never commit the actual `.env` or paste credentials into this README.

4. Start both services from the root:

   ```sh
   npm run dev
   ```

   Open **http://localhost:5173** and create an account. Vite proxies `/api` to Express; open the frontend URL rather than calling the API port from the browser. You can also start the services in separate terminals with `npm run dev -w backend` and `npm run dev -w frontend`.

### Environment variables

| Variable | Default | Purpose |
| --- | --- | --- |
| `MONGODB_URI` | `mongodb://127.0.0.1:27017` | MongoDB connection string. Replace it in `backend/.env` if using Atlas or a different host. |
| `MONGODB_DB` | `daymark` | Database name. Collections and indexes are initialized on startup. |
| `PORT` | `4000` | Express port, configured in `backend/.env`. |
| `API_TARGET` | `http://127.0.0.1:4000` | Set in the frontend process environment before starting Vite if the API uses a different address. |
| `NODE_ENV` | Unset for local use | Set to `production` for deployment over HTTPS; this enables Secure session cookies and production security headers. |
| `TEST_MONGODB_URI` | Falls back to `MONGODB_URI` or local MongoDB | Optional test server. Its database user must be allowed to create and drop a temporary test database. |

No API keys or application signing secrets are needed. Sessions use random tokens; the database stores only their hashes.

### Run the built app

```sh
npm run build
npm start
```

Open **http://localhost:4000** for a local production-build check with `NODE_ENV` unset. Express serves both the built frontend and the API. For deployment, serve the app over HTTPS with `NODE_ENV=production`.

### Reset a forgotten password

This app does not send reset emails. If someone else hosts your copy of the app, ask them for a reset code. If you run it yourself, open a terminal in the project root and replace `you@example.com` with the email you used to register:

```sh
npm run reset-password -w backend -- you@example.com
```

In Windows PowerShell, use `npm.cmd run reset-password -w backend -- you@example.com` if PowerShell blocks `npm`.

On the sign-in screen, choose **Forgot password?**, then enter your account email, the code printed in your terminal, and a new password. The code expires after 15 minutes and can be used once. A successful reset signs out existing sessions without changing your tasks. Keep the code private.

## How accounts and private tasks work

- [frontend/](frontend/) contains the React sign-in, task dashboard, task forms, and profile screens.
- [backend/src/](backend/src/) contains the Express API and MongoDB connection. MongoDB stores `users`, `sessions`, and `tasks`.
- The API normalizes emails and enforces uniqueness. Passwords are hashed with scrypt and per-password random salts. Sessions expire after seven days and use HttpOnly, SameSite=Strict cookies. Logout revokes the current session.
- On task creation, Express sets `ownerId` from the verified session, not the request body. Lists, searches, filters, and dashboard counts are scoped to that same owner. Individual reads, edits, completions, reopens, and deletes match **both** the task ID and the owner ID in MongoDB. A missing task and another user’s task both return `404`. The API does not accept ownership changes.
- Due dates are entered and displayed in the browser’s local timezone and stored as UTC instants.

## Verification

With MongoDB running, run `npm test` from the root. The integration test starts an Express server against a uniquely named MongoDB database and drops that test database afterward. It checks task isolation with two accounts, task editing and status changes, search and filters, account updates, password changes, and logout. Run `npm run build` to verify the production frontend build.

## Screenshots

**Task dashboard** (sample tasks)

![Task dashboard with status cards, filters, and a task list](docs/dashboard.png)

**Sign in**

![Sign-in screen](docs/sign-in.png)
