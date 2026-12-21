# Pipeline: Job Application Tracking System

A web app to track job applications from wishlist to offer.

## Features
- Register and log in (passwords hashed with bcrypt, sessions via JWT)
- Add, view, edit and delete applications (CRUD)
- Drag-and-drop pipeline board: Wishlist, Applied, Interview, Offer, Rejected
- Search by company or role, filter by status, sort
- Dashboard: totals, response rate, status chart, applications per month
- Follow-up reminders (due soon / overdue) and per-application status history
- Each user only ever sees their own data

## Tech stack
Node.js, Express, MongoDB (Mongoose), JWT, bcryptjs, HTML/CSS/JavaScript, Chart.js

## Run it
1. Install Node.js (v18+) and MongoDB (local, or a free MongoDB Atlas URI).
2. In this folder:
   ```
   npm install
   cp .env.example .env     # then edit JWT_SECRET (and MONGO_URI if using Atlas)
   npm start
   ```
3. Open http://localhost:5000

## API
| Method | Route | Purpose |
|---|---|---|
| POST | /api/auth/register | Create account |
| POST | /api/auth/login | Log in, returns JWT |
| GET | /api/auth/me | Current user |
| GET | /api/applications?search=&status=&sort= | List with search/filter |
| GET | /api/applications/stats | Dashboard numbers |
| POST | /api/applications | Create |
| GET | /api/applications/:id | Read one |
| PUT | /api/applications/:id | Update |
| PATCH | /api/applications/:id/status | Change status (drag and drop) |
| DELETE | /api/applications/:id | Delete |

All `/api/applications` routes need the header `Authorization: Bearer <token>`.

## Folder structure
```
server.js          app entry, DB connection
models/            User, Application schemas
routes/            auth.js, applications.js
middleware/auth.js JWT check
public/            index.html, style.css, app.js (frontend)
```
