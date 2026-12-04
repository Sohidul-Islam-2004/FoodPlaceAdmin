# Food Place

Food Place and ManuSection run under one Node.js server with one shared role-login page.

## Roles

- **Manager** — Food Place admin, staff records, attendance, and payroll: `/manager/`
- **Staff** — Food Place employee portal: `/staff/`
- **Cashier** — ManuSection menu and billing: `/cashier/`; sign in with an active staff ID and PIN, and the staff member's job title must be cashier.

Open `http://localhost:3000/`, choose a role, sign in once, and the app redirects to that role's folder. On the same browser and device, the active session is remembered for up to 30 days and returning to the site opens the signed-in app automatically. The browser stores a session token, not the manager password or staff PIN. Logging out, changing a PIN, or disabling a staff login ends the remembered session; avoid this on shared devices.

The uptime monitor can check `https://foodplaceadmin.onrender.com/health`, which returns `{"status":"ok"}` when the server is running.

After signing in, Manager, Staff, and Cashier each show an app-install option when the app is not already open in standalone mode. If the browser cannot show an install prompt, the button opens the browser-specific installation instructions.

Manager, Staff, and Cashier each have an independent frontend in `manager/public/`, `staff/public/`, and `cashier/public/`. The Manager frontend and API are self-contained in `manager/`, making the role's code safe to copy and update separately.

## Start

1. Make sure MongoDB is reachable. All three roles now use the `FoodPlace` database.
2. In PowerShell, open `C:\Users\Sohidul\Desktop\Together`.
3. Run `npm install` once, then `npm start`.
4. Open `http://localhost:3000/`.

The login configuration is in `.env`; keep it private. Manager login uses the current `ADMIN_USER` and `ADMIN_PASS` values. Cashiers use their staff ID and PIN. Restart the server after changing `.env` so the new values are loaded.

The original `Menu` database was copied into `FoodPlace` and left intact as a backup.
