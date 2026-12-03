START TRANSACTION;

INSERT INTO suppliers (name, contact, email, phone) VALUES
('Medline Distributors', 'Riya Mehta', 'orders@medline.example', '+91 90000 01001'),
('Cura Health Supply', 'Aman Shah', 'orders@cura.example', '+91 90000 01002'),
('Aster Pharma Wholesale', 'Neha Rao', 'orders@aster.example', '+91 90000 01003');

INSERT INTO medicines (sku, name, strength, category, price, reorder_level) VALUES
('MED-001', 'Paracetamol', '500 mg', 'Pain relief', 35.00, 20),
('MED-002', 'Cetirizine', '10 mg', 'Allergy', 42.00, 12),
('MED-003', 'Amoxicillin', '500 mg', 'Antibiotic', 125.00, 15),
('MED-004', 'Omeprazole', '20 mg', 'Digestive care', 89.00, 10),
('MED-005', 'Vitamin C', '500 mg', 'Supplements', 110.00, 12),
('MED-006', 'Saline Nasal Spray', '30 mL', 'Respiratory care', 145.00, 10),
('MED-007', 'Oral Rehydration Salts', '21.8 g', 'Digestive care', 25.00, 10),
('MED-008', 'Ibuprofen', '400 mg', 'Pain relief', 56.00, 15);

INSERT INTO batches (medicine_id, supplier_id, lot, expires_on, quantity) VALUES
(1, 1, 'PCM-A01', CURRENT_DATE + INTERVAL 180 DAY, 148),
(2, 2, 'CTZ-B01', CURRENT_DATE + INTERVAL 92 DAY, 8),
(3, 1, 'AMX-A01', CURRENT_DATE + INTERVAL 19 DAY, 72),
(4, 3, 'OMP-C01', CURRENT_DATE + INTERVAL 125 DAY, 36),
(5, 2, 'VTC-B01', CURRENT_DATE + INTERVAL 22 DAY, 58),
(6, 3, 'SNS-C01', CURRENT_DATE + INTERVAL 68 DAY, 0),
(7, 1, 'ORS-A01', CURRENT_DATE + INTERVAL 160 DAY, 43),
(8, 2, 'IBU-B01', CURRENT_DATE + INTERVAL 145 DAY, 62);

INSERT INTO sales (id, customer, payment, sold_at) VALUES
(1, 'Walk-in customer', 'UPI', TIMESTAMP(CURRENT_DATE - INTERVAL 6 DAY, '11:45:00')),
(2, 'Walk-in customer', 'Cash', TIMESTAMP(CURRENT_DATE - INTERVAL 5 DAY, '12:15:00')),
(3, 'Walk-in customer', 'Card', TIMESTAMP(CURRENT_DATE - INTERVAL 4 DAY, '10:30:00')),
(4, 'Walk-in customer', 'UPI', TIMESTAMP(CURRENT_DATE - INTERVAL 3 DAY, '14:20:00')),
(5, 'Walk-in customer', 'Cash', TIMESTAMP(CURRENT_DATE - INTERVAL 2 DAY, '15:30:00')),
(6, 'Walk-in customer', 'Card', TIMESTAMP(CURRENT_DATE - INTERVAL 1 DAY, '12:25:00')),
(7, 'Walk-in customer', 'UPI', TIMESTAMP(CURRENT_DATE, '00:00:00')),
(8, 'Walk-in customer', 'Cash', TIMESTAMP(CURRENT_DATE, '00:00:00'));

INSERT INTO sale_items (sale_id, batch_id, medicine_label, quantity, unit_price) VALUES
(1, 1, 'Paracetamol 500 mg', 4, 35.00), (1, 2, 'Cetirizine 10 mg', 2, 42.00),
(2, 5, 'Vitamin C 500 mg', 4, 110.00),
(3, 4, 'Omeprazole 20 mg', 3, 89.00),
(4, 3, 'Amoxicillin 500 mg', 4, 125.00), (4, 1, 'Paracetamol 500 mg', 4, 35.00),
(5, 8, 'Ibuprofen 400 mg', 6, 56.00),
(6, 5, 'Vitamin C 500 mg', 7, 110.00),
(7, 3, 'Amoxicillin 500 mg', 4, 125.00), (7, 2, 'Cetirizine 10 mg', 7, 42.00),
(8, 1, 'Paracetamol 500 mg', 8, 35.00), (8, 4, 'Omeprazole 20 mg', 2, 89.00);

COMMIT;
