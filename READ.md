# Food Place

Food Place and ManuSection run under one Node.js server with one shared role-login page.

## Roles

- **Manager** — Food Place admin, staff records, attendance, and payroll: `/manager/`
- **Staff** — Food Place employee portal: `/staff/`
- **Cashier** — ManuSection menu and billing: `/cashier/`; admin access uses the `CASHIER_USERNAME` and `CASHIER_PASSWORD` values in `.env`.

Cashier work is in progress. Only the admin account configured with `CASHIER_USERNAME` and `CASHIER_PASSWORD` can enter; staff cashier logins see the maintenance message. Restart the server after changing `.env`.

Open `http://localhost:3000/`, choose a role, sign in once, and the app redirects to that role's folder. On the same browser and device, Manager and Staff sessions are remembered for up to 30 days; the Cashier admin session lasts 12 hours. The browser stores a session token, not the manager password or staff PIN. Logging out, changing a PIN, or disabling a staff login ends the remembered session; avoid this on shared devices.

The uptime monitor can check `https://foodplaceadmin.onrender.com/health`, which returns `{"status":"ok"}` when the server is running.

After signing in, Manager, Staff, and the Cashier admin show an app-install prompt when the app is not already installed. Android uses the browser install prompt when available; iPhone shows Safari's Add to Home Screen instructions.

Manager, Staff, and Cashier each have an independent frontend in `manager/public/`, `staff/public/`, and `cashier/public/`. The Manager frontend and API are self-contained in `manager/`, making the role's code safe to copy and update separately.

## Start

1. Make sure MongoDB is reachable. All three roles now use the `FoodPlace` database.
2. In PowerShell, open `C:\Users\Sohidul\Desktop\Together`.
3. Run `npm install` once, then `npm start`.
4. Open `http://localhost:3000/`.

The login configuration is in `.env`; keep it private. Manager login uses the current `ADMIN_USER` and `ADMIN_PASS` values. Cashier admin login uses `CASHIER_USERNAME` and `CASHIER_PASSWORD`. Restart the server after changing `.env` so the new values are loaded.

The original `Menu` database was copied into `FoodPlace` and left intact as a backup.
