# Food Place

Food Place is a Node.js/Express application with manager, staff, and cashier portals backed by MongoDB.

## Project layout

```text
Food Place/
├── .env
├── .gitignore
├── package.json
├── package-lock.json
├── README.md
├── src/
│   ├── app.js
│   ├── server.js
│   ├── config/
│   │   ├── db.js
│   │   └── schema.js
│   ├── modules/
│   │   ├── manager/
│   │   │   ├── manager.controller.js
│   │   │   ├── dailyHisab.service.js
│   │   │   └── manager.routes.js
│   │   ├── cashier/
│   │   │   ├── cashier.controller.js
│   │   │   └── cashier.routes.js
│   │   └── staff/
│   │       ├── staff.controller.js
│   │       └── staff.routes.js
│   └── middlewares/
│       └── auth.middleware.js
└── public/
    ├── index.html
    ├── manifest.json
    ├── sw.js
    ├── shared/
    │   ├── css/
    │   ├── js/
    │   └── images/
    │       ├── logo.jpg
    │       └── icons/
    └── views/
        ├── manager/
        │   ├── index.html
        │   ├── manager.css
        │   └── manager.js
        ├── cashier/
        │   ├── index.html
        │   ├── cashier.css
        │   └── cashier.js
        └── staff/
            ├── index.html
            ├── staff.css
            └── staff.js
```

The role portals are available at `/manager/`, `/cashier/`, and `/staff/`. The landing page is `/`, and `/health` is a lightweight health check.

## Configuration

Create or update `.env` in the project root. Common settings include:

- `PORT` — HTTP port (defaults to `3000`).
- `MONGO_URI` or `MONGODB_URI` — MongoDB connection string.
- `JWT_SECRET` — secret used to sign manager and staff sessions.
- `ADMIN_USER` and `ADMIN_PASS` — manager account settings.
- `CASHIER_USERNAME` and `CASHIER_PASSWORD` — cashier administrator login.
- `MENU_DB_NAME` — optional database name for cashier menu data (defaults to `FoodPlace`).

Keep `.env` private; it is ignored by Git.

## Run locally

1. Install dependencies with `npm install`.
2. Set the required environment variables in `.env`.
3. Run `npm start` (or `npm run dev` for Node's watch mode).
4. Open `http://localhost:3000/`.

The HTTP server can start without MongoDB, but database-backed portal APIs will not be available until a connection succeeds.
