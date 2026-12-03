# PharmDesk · Pharmacy Management

PharmDesk is a local pharmacy management project with an HTML, CSS, and JavaScript frontend, a Python JSON API, and a MySQL 8.4 database. The demo uses INR and fictional suppliers and transactions.

## Run locally

Requirements: Python 3.10 or later and either Docker Compose or a local MySQL 8.4 server.

### Start MySQL with Docker Compose

```sh
cp .env.example .env
docker compose up -d
docker compose logs -f mysql
```

On the first startup, Compose creates the database and application user and loads the schema and demo data. Wait for initialization to finish and for MySQL to accept connections on port 3306. Use Ctrl+C to exit the logs. MySQL keeps its records in a named volume across restarts.

### Use an existing MySQL server

Create an empty `pharmacy` database and a user for the application. Use an administrative account to load the schema and optionally the demo data.

```sh
mysql -u root -p -e 'CREATE DATABASE pharmacy CHARACTER SET utf8mb4'
mysql -u root -p pharmacy < sql/schema.sql
mysql -u root -p pharmacy < sql/demo.sql
```

Grant the application's MySQL user `SELECT`, `INSERT`, and `UPDATE` on `pharmacy.*`. Copy `.env.example` to `.env` and enter the database host, port, name, user, and password. For an empty catalog, skip the demo import. Start with one supplier, one medicine, and one received batch.

### Start the application

Run these commands from the project directory.

```sh
python3 -m venv .venv
.venv/bin/python -m pip install -r requirements.txt
.venv/bin/python app.py
```

Open [PharmDesk on localhost](http://127.0.0.1:8000). On Windows, use `.venv\Scripts\python.exe` for the virtual environment commands. To change the application port, set `APP_PORT` in `.env`. If port 3306 is already in use, set a different `DB_PORT` before starting Compose.

The app binds to loopback and assumes one trusted local operator. It has no login or patient-record features.

### Restart the installed services on this PC

The local installation uses MySQL 8.4 in `.runtime/mysql` and keeps the database in `.runtime/data`. Run these commands from the project directory to manage the app and its database:

```sh
./pharmdesk.sh start
./pharmdesk.sh status
./pharmdesk.sh stop
```

After starting the services, open [PharmDesk on localhost](http://127.0.0.1:8000). Keep this project at its installed path because the services point to the current directory.

To open the bundled MySQL client as the local database administrator, run this from the project directory:

```sh
LD_LIBRARY_PATH="$PWD/.runtime/client-lib" \
  .runtime/mysql/bin/mysql --defaults-file="$PWD/.runtime/admin.cnf" pharmacy
```

## Workflows

- **Overview** shows today's revenue and transaction count, a 7- or 30-day sales chart, and stock alerts.
- **Inventory** supports searching, stock and expiry filters, medicine creation and editing, and receiving stock by supplier, lot, and expiry date. You can add units to an existing lot using its original supplier and expiry.
- **Sales** supports checkout with Cash, Card, or UPI and shows a receipt with lot-level allocations. Search the latest 200 sales by invoice, customer, or payment.
- **Suppliers** stores supplier contacts and shows how many medicines each supplier has supplied.

## Database design

| Table | Purpose |
| --- | --- |
| `suppliers` | Supplier identity and contact details |
| `medicines` | Unique SKU, product details, price, and reorder level |
| `batches` | Supplier, lot, expiry date, and remaining units for a medicine |
| `sales` | Invoice, customer label, payment method, and timestamp |
| `sale_items` | Quantity, unit price, and medicine label for each batch allocated to a sale |

`inventory` sums stock whose expiry date is today or later. `sale_totals` computes invoice totals from stored line prices. MySQL's session date determines which batches have expired and which sales count toward today.

Checkout locks medicine rows in ID order, deducts eligible batches in expiry order, and commits the sale header, allocated lines, and deductions together. If a line cannot be filled, MySQL rolls back the entire checkout. Receipts retain the product label and unit price at the time of sale.

`app.py` serves the interface and API, `static/` contains the frontend, and `sql/` contains the schema and optional demo data. The app uses parameterized SQL for user input.
