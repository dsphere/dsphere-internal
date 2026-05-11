# DSphere Internal

[English](./README.md) | [简体中文](./README_zh-CN.md)

DSphere Internal is a monorepo: React (Vite) frontend, Node.js (Express) API, and MySQL. Use the sections below to install, configure, and run locally or via Docker.

## Table of Contents

- [Open Source](#open-source)
- [Community and Governance](#community-and-governance)
- [Prerequisites](#prerequisites)
- [Project Structure](#project-structure)
- [Installation](#installation)
- [Git hooks](#git-hooks)
- [Environment Configuration](#environment-configuration)
- [Logging Configuration](#logging-configuration)
- [Database Setup](#database-setup)
- [Running the Application](#running-the-application)
- [Running DSphere CLI](#running-dsphere-cli)
- [Deployment & Offline Release](#deployment--offline-release)
- [Database Management](#database-management)
- [PDF Font Configuration](#pdf-font-configuration)

## Open Source

DSphere Internal is licensed under the [MIT License](LICENSE).

Copyright (c) 2026 Digital Sphere (Hangzhou) Technology Co., Ltd.

For a concise overview, quick start, and repository map, see:

- [README.md](./README.md) (English)
- [README_zh-CN.md](./README_zh-CN.md) (简体中文)

## Community and Governance

- [CONTRIBUTING.md](./CONTRIBUTING.md) — how to contribute, coding expectations, and PR checklist.
- [CODE_OF_CONDUCT.md](./CODE_OF_CONDUCT.md) — community standards (Contributor Covenant).
- [SECURITY.md](./SECURITY.md) — responsible vulnerability disclosure.
- [docs/WIKI.md](./docs/WIKI.md) — documentation index (architecture, PRDs, deployment pointers).

## Prerequisites

Ensure you have the following installed on your machine:

- **Node.js** (v18 or higher recommended)
- **npm** (comes with Node.js)
- **Docker & Docker Compose** (Recommended for easiest setup)
- **MySQL Server** (v8.0 recommended, if running locally without Docker)

## Project Structure

The project is a monorepo-style setup containing both frontend and backend code:

- **Root**: Frontend React application (Vite) and Release scripts.
- `**/server`**: Backend Node.js/Express API and Development Docker configurations.
- `**/server/db`**: Database initialization scripts.
- `**/server/migrations**`: Knex migration files.

## Installation

1. **Clone the repository**.
2. **Enable Git hooks** (once, from the repository root — before or after `npm install` is fine):
  - **macOS / Linux / Git Bash**: `./enable_git_hooks.sh`
  - **Windows** (Command Prompt or double‑click): `enable_git_hooks.cmd`  
  See [Git hooks](#git-hooks) for what this does.
3. **Install dependencies**:
  - **Frontend**: Run `npm install` in the project root.
  - **Backend**: Run `npm install` in the `server/` directory.

## Git hooks

This repository stores Git hooks under `[git-hooks/](./git-hooks/)` (for example `pre-commit`, which enforces a maximum staged file size). Point Git at that directory with the commands above (also listed under [Installation](#installation)):


| Environment                              | Command                 |
| ---------------------------------------- | ----------------------- |
| macOS / Linux / Git Bash                 | `./enable_git_hooks.sh` |
| Windows (Command Prompt or double‑click) | `enable_git_hooks.cmd`  |


What the scripts do:

- Run `git config core.hooksPath git-hooks` so hooks are loaded from this repo’s `git-hooks` folder.
- On Unix-like systems, run `chmod +x` on files in `git-hooks/`. On Windows, the `.cmd` script runs `chmod` via Git Bash when `bash` is on `PATH` (optional).

Requires Git installed and the command executed from the **repository root**.

## Environment Configuration

Create a `.env` file in the **root** directory of the project. This file handles configuration for database connection, AI service, and data security.

`**.env` Template:**

```env
# Database Configuration
DB_HOST=localhost
DB_USER=root
DB_PASSWORD=password
DB_NAME=dsphere_internal


# Server Port (Optional, defaults to 8443)
PORT=8443
```

## Logging Configuration

The application uses a custom logging system that writes to both console and daily log files. You can control the verbosity of logs using the `LOG_LEVEL` environment variable.

### Log Levels

The system supports four log levels (from most to least verbose):


| Level   | Description                                       | Use Case                     |
| ------- | ------------------------------------------------- | ---------------------------- |
| `DEBUG` | All logs including detailed debugging information | Development troubleshooting  |
| `INFO`  | Informational messages including HTTP requests    | Normal development (default) |
| `WARN`  | Warnings and 4xx HTTP errors                      | Production monitoring        |
| `ERROR` | Critical errors and 5xx HTTP errors only          | Production (minimal logging) |


### Configuration

Add the following to your `.env` file to control log verbosity:

```env
# Logging Configuration
# Levels: ERROR, WARN, INFO, DEBUG
# Set to WARN to suppress HTTP request logs (recommended for production)
LOG_LEVEL=WARN
```

**Examples:**

- **Development (Verbose)**: `LOG_LEVEL=INFO` or `LOG_LEVEL=DEBUG`
- **Production (Quiet)**: `LOG_LEVEL=WARN` or `LOG_LEVEL=ERROR`
- **Suppress HTTP Logs**: `LOG_LEVEL=WARN` (removes `[INFO] [HTTP]` request logs)

### Log Files

Logs are automatically written to daily files in the `server/logs/` directory:

- `error-YYYY-MM-DD.log` - Error logs only
- `warn-YYYY-MM-DD.log` - Warning logs
- `info-YYYY-MM-DD.log` - Info logs
- `debug-YYYY-MM-DD.log` - Debug logs
- `combined-YYYY-MM-DD.log` - All logs combined

**Log Rotation**: Log files older than 30 days are automatically cleaned up.

### Common Scenarios

**Too many HTTP request logs?**

```env
LOG_LEVEL=WARN
```

**Need detailed debugging?**

```env
LOG_LEVEL=DEBUG
```

**Production deployment?**

```env
LOG_LEVEL=WARN
```

> **Note**: Changes to `LOG_LEVEL` require a server restart to take effect.

## Database Setup

This project uses **Knex.js** for database migrations.

### Option 1: Using Docker (Recommended)

**For Development (Database Only):**
Starts a MySQL 8.0 container using the configuration in `server/`.

```bash
cd server
docker-compose -f docker-compose-dev.yml up -d
cd ..
```

Once the container is running, initialize the database schema (run from `server/`):

```bash
cd server
npm run migrate
cd ..
```

### Option 2: Local MySQL

1. Create a database named `dsphere_internal`.
2. Configure your `.env` file with your local database credentials.
3. Run migrations:
  ```bash
    cd server
    npm run migrate
    cd ..
  ```

## Running the Application

### Full Stack via Docker (Release/Production Preview)

Run the entire stack (Frontend + Backend + Database) using the release configuration in the root.

```bash
docker-compose -f docker-compose.release.yml up --build
```

- **Application**: [http://localhost:8443](http://localhost:8443)

### Development Mode (Local Node + Docker DB)

1. Start the database:
  ```bash
    cd server
    docker-compose -f docker-compose-dev.yml up -d
  ```
2. Run migrations:
  ```bash
    npm run migrate
  ```
3. Start the Backend (from `server/`):
  ```bash
    npm run dev
  ```
4. Start the Frontend (from `root`):
  ```bash
    npm run dev
  ```

- **Frontend**: URL is printed when Vite starts; port comes from `VITE_DEV_SERVER_PORT` / `FRONTEND_PORT` in env (see `client/vite.config.ts`, default `5173`).
- **Backend API**: [http://localhost:8443](http://localhost:8443)

#### Local authentication (parity with production)

`server/npm run dev` sets `NODE_ENV=development` and `ALLOW_HEADER_AUTH=false`, matching production behavior: the HttpOnly `dsphere_session` cookie is the source of truth; forgeable `x-user-`* headers from the browser are stripped. Use `npm run dev:header-auth` in `server/` only for curl or header-debugging (not normal browser work). Jest and E2E keep `NODE_ENV=test`, which still allows header fallback for supertest.

## Running DSphere CLI

The Desktop Runner executes queued QA Playwright jobs on a local machine and reports logs/artifacts back to the backend.

### 1) Start backend + runner

1. Ensure the backend API is running (default: `http://localhost:8443`).
2. Go to the runner project and install dependencies:
  ```bash
   cd dsphere-cli
   npm install
  ```
3. Create runner environment config:
  ```bash
   cp .env.example .env
  ```
   On Windows PowerShell:Update `.env` values as needed (at minimum `RUNNER_SERVER_URL`).
4. Start the runner daemon:
  ```bash
   npm start
  ```

## Deployment & Offline Release

### Building for Production

```bash
cd server
docker-compose up --build -d
```

### Viewing Logs

```bash
cd server
docker-compose logs -f
```

## Database Management

We use **Knex** to manage database schema changes. Commands should be run from the `server/` directory.

- **Apply Migrations**:
  ```bash
  npm run migrate
  ```
- **Rollback Last Migration**:
  ```bash
  npx knex migrate:rollback
  ```
- **Create New Migration**:
  ```bash
  npx knex migrate:make migration_name
  ```

## PDF Font Configuration (Chinese Support)

To ensure Chinese characters render correctly in generated PDF quotes:

1. Create `server/fonts` directory.
2. Download **Noto Sans SC Regular** (or compatible `.ttf`).
3. Place it at `server/fonts/NotoSansSC-Regular.ttf`.

## Prisma ORM

The project also utilizes Prisma ORM for database access.

- **Schema Location**: `server/prisma/schema.prisma`
- **Generate Client**:
If you change the schema, regenerate the client:
  ```bash
  cd server
  npx prisma generate
  ```

## Test Workflow (Local End-to-End)

To run tests locally reliably, use the following scripts (run in the `server/` directory):

- **Generate Prisma Client**:
  ```bash
  npm run prisma:generate
  ```
- **Test Environment Migrations** (automatically generates Prisma client first):
  ```bash
  npm run test:migrate
  ```
- **Prepare Test DB and Migrate** (starts test DB, waits until ready, then migrates):
  ```bash
  npm run test:db:setup
  ```
- **One-Click End-to-End Test Flow** (start test DB → generate Prisma → migrate → run server tests → tear down DB):
  ```bash
  npm run test:full
  ```

Notes:

- Tests use `.env.test` and run sequentially to avoid DB contention.
- If the DB container is slow to start, `test:db:setup` includes a wait to ensure migrations run reliably.

