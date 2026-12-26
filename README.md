# Food Place

Food Place is a Node.js/Express application with manager, staff, and cashier portals backed by MongoDB.

## Project layout

```text
Food Place/
├── .gitignore
├── package.json
├── package-lock.json
├── README.md
├── src/
│   ├── app.js
│   ├── server.js
│   ├── config/
│   ├── middlewares/
│   ├── modules/
│   │   ├── activity/
│   │   ├── cashier/
│   │   ├── inventory/
│   │   ├── manager/
│   │   ├── notice/
│   │   ├── shop/
│   │   ├── staff/
│   │   ├── super-admin/
│   │   └── verify/
│   └── utils/
├── scripts/
│   └── lib/
├── notes/
│   └── cashier-bill-sync/  # Draft files; not loaded by the app
├── backups/                # Local backups and archives; ignored by Git
├── test/
└── public/
    ├── index.html
    ├── manifest.json
    ├── sw.js
    ├── shared/
    │   ├── css/
    │   ├── js/
    │   ├── fonts/
    │   └── images/
    └── views/
        ├── cashier/
        ├── manager/
        ├── staff/
        └── super-admin/
```

`src/` contains the server and feature modules, `public/` contains the browser
portals and shared assets, `scripts/` contains operational maintenance tools,
`notes/` keeps unintegrated feature drafts separate from runtime code, and
`test/` contains the automated tests. Local backups and archives go in the
Git-ignored `backups/` directory.

The role portals are available at `/manager/`, `/super-admin/`, `/cashier/`, and `/staff/`. The landing page is `/`, and `/health` is a lightweight health check.

## Configuration

Create or update `.env` in the project root. Common settings include:

- `PORT` — HTTP port (defaults to `3000`).
- `MONGO_URI` or `MONGODB_URI` — MongoDB connection string.
- `JWT_SECRET` — secret used to sign manager and staff sessions.
- `ADMIN_USER` and `ADMIN_PASS` — the credentials for the separate Super Admin portal.
- `MENU_DB_NAME` — optional database name for cashier menu data (defaults to `FoodPlace`).

## Super Admin and manager accounts

The `.env` `ADMIN_USER` and `ADMIN_PASS` credentials sign in only at `/super-admin/`. They are not accepted by `/manager/`. The Super Admin portal works even if the database currently contains no admin accounts.

1. Sign in at `/super-admin/` with the `.env` credentials.
2. Create the first manager account with a name, username, and password (minimum 12 characters). Accounts are enabled by default and can sign in at `/manager/`.
3. Use the Super Admin portal to edit names/usernames, reset passwords, toggle manager access, or delete accounts. Changes apply immediately without redeploying or restarting.

The `/manager/` portal accepts only active admin accounts stored in the database. Disabling/deleting an account or changing its username/password invalidates its existing manager token. Keep `.env` private; it is ignored by Git.

## Cashier portal access

Only active staff whose role is cashier and whose staff PIN login is enabled can sign in at `/cashier/`. Admin usernames/passwords and other staff roles are not accepted. Managers manage staff PINs in the Manager portal; saved-bill corrections additionally require the manager-only cashier edit PIN.

## Run locally

1. Use Node.js `>=20.19.0`, then install dependencies with `npm install`.
2. Copy `.env.example` to `.env` and set the values. The server will not start without `JWT_SECRET`. Main-stock purchase edits need a MongoDB replica set (Atlas already is one).
3. Run `npm start` (or `npm run dev` for Node's watch mode).
4. Open `http://localhost:3000/`.

The HTTP server can start without MongoDB, but database-backed portal APIs will not be available until a connection succeeds.

## Staff portal access (inventory, মূল ভাণ্ডার, দোকান)

Manager (or `/staff/` admin page) staff form-এ একটি অনুমতি আছে:

- **স্টোর অ্যাক্সেস** — দিলে ইনভেন্টরির সব সেকশন (`invAccess`) ও মূল ভাণ্ডার (`portalAccess: mainstock`) দুটোই পায়। দোকানের অনুমতি বন্ধ।

API: `GET /manager/api/portal/access` পোর্টালকে জানায় কোন ট্যাব দেখাতে হবে; `/api/portal/mainstock*` ও `/api/portal/shops*` অনুমতি না থাকলে `403` দেয়।
