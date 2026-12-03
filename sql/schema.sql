CREATE TABLE suppliers (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    name VARCHAR(120) NOT NULL UNIQUE,
    contact VARCHAR(120) NOT NULL DEFAULT '',
    email VARCHAR(180) NOT NULL DEFAULT '',
    phone VARCHAR(40) NOT NULL DEFAULT ''
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE medicines (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    sku VARCHAR(32) NOT NULL UNIQUE,
    name VARCHAR(120) NOT NULL,
    strength VARCHAR(60) NOT NULL DEFAULT '',
    category VARCHAR(60) NOT NULL,
    price DECIMAL(9,2) NOT NULL CHECK (price > 0),
    reorder_level INT UNSIGNED NOT NULL DEFAULT 10
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE batches (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    medicine_id INT UNSIGNED NOT NULL,
    supplier_id INT UNSIGNED NOT NULL,
    lot VARCHAR(40) NOT NULL,
    expires_on DATE NOT NULL,
    quantity INT UNSIGNED NOT NULL,
    UNIQUE (medicine_id, lot),
    INDEX (medicine_id, expires_on, id),
    FOREIGN KEY (medicine_id) REFERENCES medicines(id),
    FOREIGN KEY (supplier_id) REFERENCES suppliers(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE sales (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    customer VARCHAR(120) NOT NULL DEFAULT '',
    payment ENUM('Cash', 'Card', 'UPI') NOT NULL,
    sold_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    INDEX (sold_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE sale_items (
    sale_id INT UNSIGNED NOT NULL,
    batch_id INT UNSIGNED NOT NULL,
    medicine_label VARCHAR(200) NOT NULL,
    quantity INT UNSIGNED NOT NULL CHECK (quantity > 0),
    unit_price DECIMAL(9,2) NOT NULL CHECK (unit_price > 0),
    PRIMARY KEY (sale_id, batch_id),
    FOREIGN KEY (sale_id) REFERENCES sales(id),
    FOREIGN KEY (batch_id) REFERENCES batches(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE VIEW inventory AS
SELECT m.id, m.sku, m.name, m.strength, m.category, m.price, m.reorder_level,
       COALESCE(SUM(CASE WHEN b.expires_on >= CURRENT_DATE THEN b.quantity ELSE 0 END), 0) AS stock,
       MIN(CASE WHEN b.expires_on >= CURRENT_DATE AND b.quantity > 0 THEN b.expires_on END) AS next_expiry
FROM medicines AS m
LEFT JOIN batches AS b ON b.medicine_id = m.id
GROUP BY m.id, m.sku, m.name, m.strength, m.category, m.price, m.reorder_level;

CREATE VIEW sale_totals AS
SELECT s.id, s.customer, s.payment, s.sold_at,
       SUM(i.quantity) AS units, SUM(i.quantity * i.unit_price) AS total
FROM sales AS s
JOIN sale_items AS i ON i.sale_id = s.id
GROUP BY s.id, s.customer, s.payment, s.sold_at;
