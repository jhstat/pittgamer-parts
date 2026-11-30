# API: how the front end reaches the back end

The React pages never touch the database. Each page calls an endpoint below, the server
checks who is calling, and one function of the data store does the work. All requests and
responses are JSON, and every path starts with `/api`.

**Signing in.** `POST /auth/login` returns a `token`. The front end keeps it and sends it on
every later request as `Authorization: Bearer <token>`.

**Errors.** A refused request returns `{ "error": { "code", "message", "details" } }` with
the HTTP status shown in the last column. Any endpoint can also return 503
`DATABASE_UNAVAILABLE` when MySQL cannot be reached.

**Usernames** ignore capitals: `JLee` and `jlee` are the same account.

| Method and path | Who | Sends | Gets back | Refusals |
| --- | --- | --- | --- | --- |
| `POST /auth/login` | anyone | `username`, `password` | `token`, `user` | 401 `BAD_LOGIN` |
| `POST /auth/register` | anyone | `username`, `password`, `name`, `kind`, `street`, `city`, `state`, `zipcode`, and `home` or `business` | `token`, `user` | 400 `INVALID_INPUT` (one message per field), 409 `USERNAME_TAKEN` |
| `POST /auth/logout` | signed in | | `ok` | |
| `GET /auth/me` | signed in | | `user` | 401 |
| `GET /product-types` | anyone | | the nine type names | |
| `GET /products` | anyone | query: `search`, `type`, `minPrice`, `maxPrice` | products | 400 when a price is not a number |
| `GET /products/:productID` | anyone | | one product | 404 |
| `GET /products/:productID/recommendations` | anyone | | `boughtNext`, `boughtTogether`, `similar` | 404 |
| `GET /feed/top-sellers` | anyone | query: `type` | products with `unitsSold` | |
| `GET /feed/for-you` | customer | | products with `reason` | 401, 403 |
| `GET /feed/discover` | customer | | products with `reason` | 401, 403 |
| `POST /orders` | customer | `items`: list of `productID`, `quantity` | the new order | 400 (also `UNKNOWN_PRODUCT`), 409 `OUT_OF_STOCK` (lists each short item), 409 `NO_SALESPERSON` |
| `GET /orders` | customer | | own orders, newest first | |
| `GET /sales/orders` | salesperson | | orders assigned to them | |
| `PATCH /sales/orders/:orderNumber/lines/:productID` | salesperson | `priceAtSale` | the updated order | 400, 403 `NOT_YOUR_ORDER`, 404 |
| `GET /admin/products` | administrator | | products with `cost` | |
| `POST /admin/products` | administrator | `name`, `productType`, `price`, `cost`, `inventoryAmount` | the new product | 400 |
| `POST /admin/products/:productID/stock` | administrator | `add` | the updated product | 400, 404 |
| `GET /admin/reports` | administrator | query: `period` = `30`, `90`, `year`, `all` | `totals`, `byProduct`, `byType`, `byRegion` | |
| `GET /admin/reports/business-buyers` | administrator | query: `productID`, `period` | top five business customers | 404 |
| `POST /planner` | anyone | `budget`, `use` = `gaming`, `streaming`, `editing`, `office` | `parts`, `total`, `overBudget` | 400 |

## Shapes

- **product:** `productID`, `name`, `productType`, `price`, `inventoryAmount`. Cost is added only on the administrator routes.
- **user:** `userID`, `username`, `userType`, `name`, plus `customerID` and address fields for a customer, `salespersonID` and `store` for a salesperson, `adminID` for an administrator.
- **order:** `orderNumber`, `date`, `customer`, `salesperson` (with `store`), `lines` (`productID`, `name`, `productType`, `quantity`, `priceAtSale`, `listPrice`), `total`.

Field names match the column names in the DDL.

## Where the database comes in

`server/src/store/mysql.js` holds every SQL statement: one function per operation, against
the tables in `db/schema.sql`. Values always go in as `?` placeholders, never pasted into
the SQL text. Registration and checkout each run as one transaction, and checkout locks the
product rows it sells with `SELECT ... FOR UPDATE`, so two customers cannot both buy the
last unit.

`server/src/store/memory.js` implements the same operations on sample data with no database
(`npm run start:sample`). `npm run check:mysql` compares the two stores on the same data.
