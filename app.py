import json
import logging
import os
import re
from datetime import date, datetime
from decimal import Decimal
from http import HTTPStatus
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit

import pymysql
from pymysql.cursors import DictCursor

ROOT = Path(__file__).resolve().parent
FILES = {
    "/": ("index.html", "text/html; charset=utf-8"),
    "/styles.css": ("styles.css", "text/css; charset=utf-8"),
    "/app.js": ("app.js", "text/javascript; charset=utf-8"),
}


class RequestError(Exception):
    def __init__(self, message, status=400):
        super().__init__(message)
        self.status = status


def connection():
    return pymysql.connect(
        host=os.getenv("DB_HOST", "127.0.0.1"),
        port=int(os.getenv("DB_PORT", "3306")),
        user=os.getenv("DB_USER", "pharmacy_app"),
        password=os.environ["DB_PASSWORD"],
        database=os.getenv("DB_NAME", "pharmacy"),
        charset="utf8mb4",
        cursorclass=DictCursor,
        connect_timeout=4,
    )


def rows(cursor, sql, params=()):
    cursor.execute(sql, params)
    return cursor.fetchall()


def dashboard(cursor):
    today = rows(cursor, "SELECT CURRENT_DATE AS today")[0]["today"]
    return {
        "today": today,
        "inventory": rows(cursor, "SELECT * FROM inventory ORDER BY name, sku"),
        "alerts": rows(cursor, """
            SELECT b.id, m.id AS medicine_id, m.name, m.strength, b.lot, b.quantity, b.expires_on
            FROM batches b JOIN medicines m ON m.id = b.medicine_id
            WHERE b.quantity > 0 AND b.expires_on <= CURRENT_DATE + INTERVAL 30 DAY
            ORDER BY b.expires_on, b.id
        """),
        "sales": rows(cursor, "SELECT * FROM sale_totals ORDER BY sold_at DESC, id DESC LIMIT 200"),
        "daily": rows(cursor, """
            SELECT DATE(sold_at) AS day, COUNT(*) AS transactions, SUM(total) AS total
            FROM sale_totals
            WHERE sold_at >= CURRENT_DATE - INTERVAL 29 DAY AND sold_at < CURRENT_DATE + INTERVAL 1 DAY
            GROUP BY DATE(sold_at)
        """),
        "suppliers": rows(cursor, """
            SELECT s.*, COUNT(DISTINCT b.medicine_id) AS medicines
            FROM suppliers s LEFT JOIN batches b ON b.supplier_id = s.id
            GROUP BY s.id, s.name, s.contact, s.email, s.phone
            ORDER BY s.name
        """),
    }


def field(data, key, limit, optional=False):
    value = data.get(key, "")
    if not isinstance(value, str) or len(value.strip()) > limit or (not optional and not value.strip()):
        raise RequestError(f"Enter a valid {key.replace('_', ' ')} (up to {limit} characters).")
    return value.strip()


def integer(data, key, minimum=1, maximum=1_000_000):
    value = data.get(key)
    if type(value) is not int or not minimum <= value <= maximum:
        raise RequestError(f"{key.replace('_', ' ').capitalize()} must be a whole number from {minimum} to {maximum}.")
    return value


def medicine_values(data):
    price = field(data, "price", 12)
    if not re.fullmatch(r"[0-9]{1,7}(?:\.[0-9]{1,2})?", price) or Decimal(price) <= 0:
        raise RequestError("Enter a positive price with at most two decimal places.")
    return (
        field(data, "sku", 32).upper(), field(data, "name", 120), field(data, "strength", 60, True),
        field(data, "category", 60), Decimal(price), integer(data, "reorder_level", 0),
    )


def batch_values(cursor, data, medicine_id):
    try:
        expiry = date.fromisoformat(field(data, "expires_on", 10))
    except ValueError as exc:
        raise RequestError("Enter a valid expiry date.") from exc
    today = rows(cursor, "SELECT CURRENT_DATE AS today")[0]["today"]
    if expiry < today:
        raise RequestError("The batch expiry date has already passed.")
    supplier_id = integer(data, "supplier_id", maximum=4_294_967_295)
    if not rows(cursor, "SELECT id FROM suppliers WHERE id=%s", (supplier_id,)):
        raise RequestError("Select an existing supplier.")
    return medicine_id, supplier_id, field(data, "lot", 40).upper(), expiry, integer(data, "quantity")


def lock_medicine(cursor, medicine_id):
    results = rows(cursor, "SELECT * FROM medicines WHERE id=%s FOR UPDATE", (medicine_id,))
    if not results:
        raise RequestError("Medicine not found.", 404)
    return results[0]


def add_batch(cursor, data, medicine_id):
    lock_medicine(cursor, medicine_id)
    values = batch_values(cursor, data, medicine_id)
    existing = rows(cursor, """
        SELECT id, supplier_id, expires_on, quantity FROM batches
        WHERE medicine_id=%s AND lot=%s FOR UPDATE
    """, (medicine_id, values[2]))
    if not existing:
        cursor.execute("""
            INSERT INTO batches (medicine_id, supplier_id, lot, expires_on, quantity)
            VALUES (%s,%s,%s,%s,%s)
        """, values)
        return
    batch = existing[0]
    if batch["supplier_id"] != values[1] or batch["expires_on"] != values[3]:
        raise RequestError("Use the same supplier and expiry when restocking an existing lot.", 409)
    if batch["quantity"] + values[4] > 1_000_000:
        raise RequestError("A batch can hold up to 1,000,000 units.")
    cursor.execute("UPDATE batches SET quantity=quantity+%s WHERE id=%s", (values[4], batch["id"]))


def record_sale(cursor, data):
    items = data.get("items")
    if not isinstance(items, list) or not 1 <= len(items) <= 50:
        raise RequestError("Add between 1 and 50 sale lines.")
    requested = {}
    for item in items:
        if not isinstance(item, dict):
            raise RequestError("Enter valid sale lines.")
        medicine_id = integer(item, "medicine_id", maximum=4_294_967_295)
        if medicine_id in requested:
            raise RequestError("Enter each medicine on one sale line.")
        requested[medicine_id] = integer(item, "quantity")
    payment = field(data, "payment", 10)
    if payment not in ("Cash", "Card", "UPI"):
        raise RequestError("Select a payment method.")
    customer = field(data, "customer", 120, True) or "Walk-in customer"

    cursor.execute("INSERT INTO sales (customer, payment) VALUES (%s,%s)", (customer, payment))
    sale_id = cursor.lastrowid
    # Acquire medicine and batch locks in a consistent order across checkouts.
    for medicine_id in sorted(requested):
        medicine = lock_medicine(cursor, medicine_id)
        batches = rows(cursor, """
            SELECT id, quantity FROM batches
            WHERE medicine_id=%s AND expires_on >= CURRENT_DATE AND quantity > 0
            ORDER BY expires_on, id FOR UPDATE
        """, (medicine_id,))
        remaining = requested[medicine_id]
        if sum(batch["quantity"] for batch in batches) < remaining:
            raise RequestError(f"Only {sum(batch['quantity'] for batch in batches)} units of {medicine['name']} are available.", 409)
        label = " ".join(filter(None, (medicine["name"], medicine["strength"])))
        for batch in batches:
            quantity = min(remaining, batch["quantity"])
            cursor.execute("""
                INSERT INTO sale_items (sale_id, batch_id, medicine_label, quantity, unit_price)
                VALUES (%s,%s,%s,%s,%s)
            """, (sale_id, batch["id"], label, quantity, medicine["price"]))
            cursor.execute("UPDATE batches SET quantity=quantity-%s WHERE id=%s", (quantity, batch["id"]))
            remaining -= quantity
            if not remaining:
                break
    return sale_id


def get_api(cursor, path):
    if path == "/api/dashboard":
        return dashboard(cursor)
    matches = re.fullmatch(r"/api/(sales|medicines)/([0-9]{1,10})", path)
    if not matches:
        raise RequestError("Page not found.", 404)
    kind, key = matches.group(1), int(matches.group(2))
    if kind == "sales":
        sale = rows(cursor, "SELECT * FROM sale_totals WHERE id=%s", (key,))
        if not sale:
            raise RequestError("Sale not found.", 404)
        return {"sale": sale[0], "items": rows(cursor, """
            SELECT i.medicine_label, b.lot, i.quantity, i.unit_price
            FROM sale_items i JOIN batches b ON b.id = i.batch_id
            WHERE i.sale_id=%s ORDER BY i.medicine_label, b.lot
        """, (key,))}
    medicine = rows(cursor, "SELECT * FROM inventory WHERE id=%s", (key,))
    if not medicine:
        raise RequestError("Medicine not found.", 404)
    return {"medicine": medicine[0], "batches": rows(cursor, """
        SELECT b.*, s.name AS supplier FROM batches b JOIN suppliers s ON s.id=b.supplier_id
        WHERE b.medicine_id=%s ORDER BY b.expires_on, b.id
    """, (key,))}


def write_api(cursor, method, path, data):
    if method == "POST" and path == "/api/medicines":
        cursor.execute("""
            INSERT INTO medicines (sku, name, strength, category, price, reorder_level)
            VALUES (%s,%s,%s,%s,%s,%s)
        """, medicine_values(data))
        medicine_id = cursor.lastrowid
        if data.get("lot"):
            add_batch(cursor, data, medicine_id)
        return {"id": medicine_id}
    if method == "POST" and path == "/api/suppliers":
        cursor.execute("INSERT INTO suppliers (name, contact, email, phone) VALUES (%s,%s,%s,%s)", (
            field(data, "name", 120), field(data, "contact", 120, True),
            field(data, "email", 180, True), field(data, "phone", 40, True),
        ))
        return {"id": cursor.lastrowid}
    if method == "POST" and path == "/api/sales":
        return {"id": record_sale(cursor, data)}
    match = re.fullmatch(r"/api/medicines/([0-9]{1,10})(/batches)?", path)
    if match:
        medicine_id = int(match.group(1))
        if method == "POST" and match.group(2):
            add_batch(cursor, data, medicine_id)
            return {"id": medicine_id}
        if method == "PUT" and not match.group(2):
            lock_medicine(cursor, medicine_id)
            cursor.execute("""
                UPDATE medicines SET sku=%s, name=%s, strength=%s, category=%s, price=%s, reorder_level=%s
                WHERE id=%s
            """, (*medicine_values(data), medicine_id))
            return {"id": medicine_id}
    raise RequestError("Page not found.", 404)


def encode(value):
    if isinstance(value, (date, datetime)):
        return value.isoformat()
    if isinstance(value, Decimal):
        return str(value)
    raise TypeError(type(value))


class Handler(BaseHTTPRequestHandler):
    def send(self, status, body, content_type):
        self.send_response(status)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def send_json(self, status, data):
        self.send(status, json.dumps(data, default=encode).encode(), "application/json; charset=utf-8")

    def read_payload(self):
        if self.headers.get_content_type() != "application/json":
            raise RequestError("Send an application/json request.", 415)
        try:
            length = int(self.headers.get("Content-Length", "0"))
            if not 1 <= length <= 64_000:
                raise RequestError("Invalid request body size.")
            data = json.loads(self.rfile.read(length))
        except (ValueError, RecursionError) as exc:
            raise RequestError("Invalid JSON.") from exc
        if not isinstance(data, dict):
            raise RequestError("Send a JSON object.")
        return data

    def handle_request(self):
        try:
            path = urlsplit(self.path).path
            if self.command == "GET" and path in FILES:
                filename, content_type = FILES[path]
                self.send(HTTPStatus.OK, (ROOT / "static" / filename).read_bytes(), content_type)
                return
            if not path.startswith("/api/"):
                raise RequestError("Page not found.", 404)
            data = None if self.command == "GET" else self.read_payload()
            with connection() as db, db.cursor() as cursor:
                if data is None:
                    result = get_api(cursor, path)
                else:
                    result = write_api(cursor, self.command, path, data)
                    db.commit()
            self.send_json(201 if self.command == "POST" else 200, result)
        except RequestError as exc:
            self.send_json(exc.status, {"error": str(exc)})
        except pymysql.err.IntegrityError as exc:
            message = "A record with that SKU or supplier name already exists." if exc.args[0] == 1062 else "The change conflicts with existing records."
            self.send_json(409, {"error": message})
        except pymysql.err.OperationalError as exc:
            logging.error("Database operation failed: %s", exc)
            message = "The database is busy. Refresh and try again." if exc.args[0] in (1205, 1213) else "Cannot reach MySQL. Check the database service and configuration."
            self.send_json(503, {"error": message})
        except pymysql.MySQLError:
            logging.exception("Database request failed")
            self.send_json(500, {"error": "The database could not complete this request. Check that the schema is installed."})

    do_GET = handle_request
    do_POST = handle_request
    do_PUT = handle_request


def main():
    env_file = ROOT / ".env"
    if env_file.exists():
        for line in env_file.read_text().splitlines():
            if line.strip() and not line.lstrip().startswith("#"):
                key, value = line.split("=", 1)
                os.environ.setdefault(key.strip(), value.strip())
    if not os.getenv("DB_PASSWORD"):
        raise SystemExit("Copy .env.example to .env or set DB_PASSWORD in your environment.")
    with ThreadingHTTPServer(("127.0.0.1", int(os.getenv("APP_PORT", "8000"))), Handler) as server:
        print(f"Pharmacy Management at http://127.0.0.1:{server.server_port}", flush=True)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass


if __name__ == "__main__":
    main()
