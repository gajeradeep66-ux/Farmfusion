# FarmFusion 🌱

Online agricultural marketplace for seeds, farming tools, and crop care essentials.

## 🌐 Live Website & Production URL
- **Live Application**: [https://farmfusion-nine.vercel.app/](https://farmfusion-nine.vercel.app/)

## 📁 Project Structure

- `frontend/` - React 19 + Vite + Tailwind CSS
- `backend/` - Node.js + Express + MongoDB REST API (serves UI & API)
- `vercel.json` - 1-Click Unified Full-Stack for vercel

## 💻 Run Locally

### 1. Install Dependencies
```bash
npm install --prefix backend
npm install --prefix frontend
```

### 2. Configure Environment
Copy `backend/.env.example` to `backend/.env`:
```bash
Copy-Item backend\.env.example backend\.env   # Windows
cp backend/.env.example backend/.env          # Linux/Mac
```
Set values in `backend/.env`:
- `MONGO_URI` = MongoDB Atlas or local connection URL
- `JWT_SECRET` = Your secret key for auth tokens
- `ADMIN_PASSWORD` = Password for default admin
- `FRONTEND_URL` = `http://localhost:5173`

### 3. Start Development
Run backend (Terminal 1):
```bash
npm run dev --prefix backend
```
Run frontend (Terminal 2):
```bash
npm run dev --prefix frontend
```
- Website: `http://localhost:5173`
- API Health: `http://localhost:7854/api/health`

## 🚀 1-Click Deploy to Render (Blueprint)

### Step 1: MongoDB Network Access
In [MongoDB Atlas](https://cloud.mongodb.com/) > **Network Access** > **IP Access List**:
- Add IP: `0.0.0.0/0` (Allow Access from Anywhere).

### Step 2: Push to GitHub
```bash
git add .
git commit -m "Deploy to Render"
git push origin main
```

## 🔑 Access & Admin Login

- **Direct Website URL**: `https://farmfusion-nine.vercel.app/`
- **Admin Email**: `admin@farmfusion.com`
- **Admin Password**: Your configured `ADMIN_PASSWORD`
- **Admin Dashboard**: Sign in at `/login`, then visit `/admin`
