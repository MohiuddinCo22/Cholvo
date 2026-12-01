# CHOLVO — Windows 11 Test & Build Guide

## Requirements

- Windows 11
- Node.js 20 or newer (Node.js 26 is supported by the current scripts)
- npm installed with Node.js
- Internet access for the first dependency installation

Open PowerShell or Windows Terminal in the extracted CHOLVO repository root (the folder containing the root `package.json`).

## One-time dependency installation

Run:

```powershell
npm run install:all
```

This installs dependencies separately for Backend, Customer App, Merchant App and Rider App. It may take several minutes and requires access to the npm registry. Do not interrupt it while npm is downloading packages.

## Run all currently configured unit tests

```powershell
npm test
```

This runs:
- Backend Node.js test suite
- Merchant App Node.js test suite
- Rider App Node.js test suite

The Customer App currently has no dedicated unit-test files. Its production build is included in the build command below.

## Run source and static checks

```powershell
npm run check
```

This runs the Backend JavaScript syntax scan and static JSON/admin-script checks using Node.js scripts (no Bash, `find`, or `xargs` required).

## Build all three apps

```powershell
npm run build
```

This builds Customer App, Merchant App and Rider App with their locally installed Vite versions.

## Firebase Emulator security tests

First install the separate rules-test dependencies:

```powershell
cd backend/rules-tests
npm install
cd ../..
```

Then run:

```powershell
npm run test:emulator
```

The emulator test requires the Firebase Emulator ports to be free. If port 8080 or another configured port is already in use, close the conflicting process before retrying.

## Important

- Run commands from the repository root unless a step explicitly says to change folders.
- Do not upload real `.env`, `.dev.vars`, Firebase service-account JSON, API keys, or passwords to GitHub.
- A passing unit-test/build result does not replace Firebase Emulator, Staging end-to-end, Android/iOS real-device or production-readiness checks.
- If a command fails, copy the complete terminal output from the first error line through the final summary. Do not delete lockfiles or dependency folders as a first troubleshooting step.
