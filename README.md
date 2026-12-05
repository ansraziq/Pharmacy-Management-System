# Pharmacy Management System — Backend API

Standalone **Node.js + Express.js + MongoDB + Mongoose** MVC REST API backend for the Pharmacy Management System.

## Prerequisites
- Node.js v18+ LTS
- Local MongoDB Community Server listening on `127.0.0.1:27017`

## Start Local MongoDB (Windows 11 PowerShell as Administrator)
```powershell
net start MongoDB
Test-NetConnection 127.0.0.1 -Port 27017
```

## Installation & Setup (Windows 11 PowerShell)
```powershell
npm install
Copy-Item .env.example .env
npm run server
```
The API server runs on `http://localhost:5000` (health check: `GET http://localhost:5000/api/health`).

## Environment Variables (`.env`)
```env
PORT=5000
NODE_ENV=development
MONGO_URI=mongodb://127.0.0.1:27017/pharmacy_management
JWT_SECRET=replace_with_a_secure_random_secret
JWT_EXPIRES_IN=1d
CLIENT_URL=http://localhost:5173
```

## Optional Sample Data & Default Admin Seeder
```powershell
npm run seed
```
If no admin exists in MongoDB, `scripts/seed.js` creates:
- **Email:** `admin@pharmacy.local`
- **Password:** `Admin@12345`

## Available Scripts
- `npm run server` — Start backend with `nodemon` (`http://localhost:5000`)
- `npm start` — Start backend with `node index.js`
- `npm run seed` — Seed sample pharmacy data and initial admin
- `npm run test:unit` — Run Node.js unit tests (FEFO, totals, invoices, middleware)
- `npm run test:api` — Run end-to-end API tests against running server + MongoDB

## Postman Collection
Import `postman/Pharmacy-Management-System.postman_collection.json` (47 endpoints) into Postman.
