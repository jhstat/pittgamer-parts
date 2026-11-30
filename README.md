# Pittgamer Parts

A web store for PC components: the INFSCI 2710 term project. It has a React front end
(`frontend/`), an API server (`server/`), and the database schema (`db/`).

## Run it

You need Node 20.12 or newer and MySQL 8.0.16 or newer, with MySQL running.

```
cd server
npm install
npm run db:reset      # creates the database, the 11 tables and the sample data
npm start             # API on http://localhost:3001

cd frontend
npm install
npm run dev           # pages on http://localhost:5173
```

For a single process, as in the demo: run `npm run build` in `frontend/`, then `npm start`
in `server/`, and open http://localhost:3001.

The server looks for MySQL on this machine, with user `root` and no password. If yours
differs, copy `server/.env.example` to `server/.env` and change the lines that differ.

`npm run db:reset` erases the project's tables and loads the sample data again. Run it
whenever you want a clean start.

With no MySQL at hand, `npm run start:sample` runs the same app on sample data held in
memory. That data resets when the server restarts.

## Sample sign-ins

| Kind of user | Username | Password |
| --- | --- | --- |
| Customer | `jlee` | `demo1234` |
| Salesperson | `dwhitfield` | `demo1234` |
| Administrator | `admin` | `admin1234` |

Every generated customer and salesperson uses `demo1234`.

## See the SQL

Start the server with `SQL_LOG=1` (or put that line in `server/.env`) and it prints every
SQL statement as it runs, with the values filled in. Placing an order, for example, prints
the whole transaction from `START TRANSACTION` to `COMMIT`.

## Check it

- `npm run check:mysql` in `server/` loads the sample data into a scratch database and
  compares every function of the MySQL store with the sample-data store. It also checks
  that a failed registration or order leaves nothing behind, and that five customers
  buying the last unit at once produce exactly one order. It never touches the project
  database.
- With the server running, `npm run smoke` in `server/` walks through what each kind of
  user does over HTTP. It adds a few test rows; `npm run db:reset` removes them.

Both print every check as PASS or FAIL.

## Layout

- `API.md`: every endpoint, who may call it, and what it returns.
- `frontend/src/pages/`: one file per page. `api.js` holds every call to the server.
- `server/src/index.js`: the routes, with the checks on who is calling and what they sent.
- `server/src/store/mysql.js`: every SQL statement of the app, one function per operation.
- `server/src/store/memory.js`: the same operations on sample data in memory.
- `server/src/seed.js`: the sample data. `server/src/load.js`: loads it into MySQL.
- `db/schema.sql`: the table definitions.

## Known limits

- Sign-in sessions are kept in the server's memory, so restarting the server signs
  everyone out.
- The server speaks plain HTTP. Passwords are stored as salted hashes, but they travel
  unencrypted unless the host adds HTTPS.
- Order dates are stored in UTC.
