-- =====================================================================
--  ShopSphere OMS  |  Sample data (ported from the DDA report's MySQL seed)
--  Demo logins:  customers -> <email> / password123     admin -> admin / admin123
--
--  Orders are loaded through the same triggers the application uses, so
--  stock, the ledger and the audit trail are all consistent. Events are
--  suppressed so seeding does not flood the queues with 78 order emails.
--  Applied by: python -m scripts.migrate --seed   (refuses to run twice)
-- =====================================================================
set local timezone = 'Asia/Kolkata';         -- seed timestamps are IST wall-clock times
set local app.actor = 'seed';
set local app.suppress_events = 'on';
set local app.allow_amount_edit = 'on';      -- totals are computed after the lines exist

insert into shop.admins (username, full_name, role, password_hash) values
  ('admin', 'Store Administrator', 'ADMIN', 'pbkdf2:sha256:600000$Qa7nV2sD4hJk9LpE$f5c347b569357ba252af4f9117292e69d491a3f25a13a1957adec9185a83506c'),
  ('ops', 'Operations Manager', 'OPS', 'pbkdf2:sha256:600000$Qa7nV2sD4hJk9LpE$f5c347b569357ba252af4f9117292e69d491a3f25a13a1957adec9185a83506c');

insert into shop.categories (category_id, name, description, parent_id) values
  (1, 'Electronics', 'Gadgets and devices', NULL),
  (2, 'Mobiles', 'Smartphones and accessories', 1),
  (3, 'Laptops', 'Notebooks and ultrabooks', 1),
  (4, 'Audio', 'Headphones and speakers', 1),
  (5, 'Fashion', 'Clothing and footwear', NULL),
  (6, 'Footwear', 'Shoes and sandals', 5),
  (7, 'Home & Kitchen', 'Appliances and cookware', NULL),
  (8, 'Books', 'Print books', NULL),
  (9, 'Sports & Fitness', 'Equipment and gear', NULL);

insert into shop.suppliers (supplier_id, name, contact_email, phone, city) values
  (1, 'Galaxy Distributors', 'sales@galaxydist.in', '9810000001', 'Delhi'),
  (2, 'TechNova Imports', 'orders@technova.in', '9820000002', 'Mumbai'),
  (3, 'UrbanThreads Pvt Ltd', 'supply@urbanthreads.in', '9830000003', 'Bengaluru'),
  (4, 'HomeEase Traders', 'hello@homeease.in', '9840000004', 'Chennai'),
  (5, 'Readwell Books', 'trade@readwell.in', '9850000005', 'Kolkata');

insert into shop.customers (customer_id, first_name, last_name, email, phone, password_hash, created_at) values
  (1, 'Aarav', 'Sharma', 'aarav.sharma@example.com', '9876500001', 'pbkdf2:sha256:600000$Xk3fP9qLm2Zt8wRa$f4259c0aa68063b675e27edef20f735d8efa5063dfd5adaeeb065d179a5c4aed', '2026-06-10 09:00:00'),
  (2, 'Diya', 'Patel', 'diya.patel@example.com', '9876500002', 'pbkdf2:sha256:600000$Xk3fP9qLm2Zt8wRa$f4259c0aa68063b675e27edef20f735d8efa5063dfd5adaeeb065d179a5c4aed', '2026-05-02 19:00:00'),
  (3, 'Vihaan', 'Reddy', 'vihaan.reddy@example.com', '9876500003', 'pbkdf2:sha256:600000$Xk3fP9qLm2Zt8wRa$f4259c0aa68063b675e27edef20f735d8efa5063dfd5adaeeb065d179a5c4aed', '2026-05-18 11:00:00'),
  (4, 'Ananya', 'Iyer', 'ananya.iyer@example.com', '9876500004', 'pbkdf2:sha256:600000$Xk3fP9qLm2Zt8wRa$f4259c0aa68063b675e27edef20f735d8efa5063dfd5adaeeb065d179a5c4aed', '2026-05-15 10:00:00'),
  (5, 'Kabir', 'Singh', 'kabir.singh@example.com', '9876500005', 'pbkdf2:sha256:600000$Xk3fP9qLm2Zt8wRa$f4259c0aa68063b675e27edef20f735d8efa5063dfd5adaeeb065d179a5c4aed', '2026-06-17 09:00:00'),
  (6, 'Meera', 'Nair', 'meera.nair@example.com', '9876500006', 'pbkdf2:sha256:600000$Xk3fP9qLm2Zt8wRa$f4259c0aa68063b675e27edef20f735d8efa5063dfd5adaeeb065d179a5c4aed', '2026-06-13 19:00:00'),
  (7, 'Rohan', 'Gupta', 'rohan.gupta@example.com', '9876500007', 'pbkdf2:sha256:600000$Xk3fP9qLm2Zt8wRa$f4259c0aa68063b675e27edef20f735d8efa5063dfd5adaeeb065d179a5c4aed', '2026-06-04 09:00:00'),
  (8, 'Isha', 'Banerjee', 'isha.banerjee@example.com', '9876500008', 'pbkdf2:sha256:600000$Xk3fP9qLm2Zt8wRa$f4259c0aa68063b675e27edef20f735d8efa5063dfd5adaeeb065d179a5c4aed', '2026-06-07 14:00:00'),
  (9, 'Arjun', 'Mehta', 'arjun.mehta@example.com', '9876500009', 'pbkdf2:sha256:600000$Xk3fP9qLm2Zt8wRa$f4259c0aa68063b675e27edef20f735d8efa5063dfd5adaeeb065d179a5c4aed', '2026-05-03 08:00:00'),
  (10, 'Sara', 'Khan', 'sara.khan@example.com', '9876500010', 'pbkdf2:sha256:600000$Xk3fP9qLm2Zt8wRa$f4259c0aa68063b675e27edef20f735d8efa5063dfd5adaeeb065d179a5c4aed', '2026-05-06 11:00:00'),
  (11, 'Nikhil', 'Rao', 'nikhil.rao@example.com', '9876500011', 'pbkdf2:sha256:600000$Xk3fP9qLm2Zt8wRa$f4259c0aa68063b675e27edef20f735d8efa5063dfd5adaeeb065d179a5c4aed', '2026-05-15 16:00:00'),
  (12, 'Priya', 'Das', 'priya.das@example.com', '9876500012', 'pbkdf2:sha256:600000$Xk3fP9qLm2Zt8wRa$f4259c0aa68063b675e27edef20f735d8efa5063dfd5adaeeb065d179a5c4aed', '2026-06-08 08:00:00');

insert into shop.addresses (address_id, customer_id, label, line1, line2, city, state, postal_code, country, is_default) values
  (1, 1, 'Home', '144, Park Street', NULL, 'Bengaluru', 'Karnataka', '560001', 'India', TRUE),
  (2, 2, 'Home', '184, Hill Crest Avenue', NULL, 'Ahmedabad', 'Gujarat', '380001', 'India', TRUE),
  (3, 3, 'Home', '180, Gandhi Nagar', NULL, 'Hyderabad', 'Telangana', '500001', 'India', TRUE),
  (4, 3, 'Office', 'Tower D, Tech Park', 'Floor 5', 'Hyderabad', 'Telangana', '500007', 'India', FALSE),
  (5, 4, 'Home', '115, Gandhi Nagar', NULL, 'Chennai', 'Tamil Nadu', '600001', 'India', TRUE),
  (6, 5, 'Home', '72, MG Road', NULL, 'New Delhi', 'Delhi', '110001', 'India', TRUE),
  (7, 6, 'Home', '195, Park Street', NULL, 'Kochi', 'Kerala', '682001', 'India', TRUE),
  (8, 6, 'Office', 'Tower D, Tech Park', 'Floor 7', 'Kochi', 'Kerala', '682007', 'India', FALSE),
  (9, 7, 'Home', '72, Park Street', NULL, 'Pune', 'Maharashtra', '411001', 'India', TRUE),
  (10, 8, 'Home', '56, Lake View Layout', NULL, 'Kolkata', 'West Bengal', '700001', 'India', TRUE),
  (11, 9, 'Home', '27, MG Road', NULL, 'Mumbai', 'Maharashtra', '400001', 'India', TRUE),
  (12, 9, 'Office', 'Tower D, Tech Park', 'Floor 3', 'Mumbai', 'Maharashtra', '400007', 'India', FALSE),
  (13, 10, 'Home', '92, Lake View Layout', NULL, 'Lucknow', 'Uttar Pradesh', '226001', 'India', TRUE),
  (14, 11, 'Home', '155, Lake View Layout', NULL, 'Mysuru', 'Karnataka', '570001', 'India', TRUE),
  (15, 12, 'Home', '207, MG Road', NULL, 'Bhubaneswar', 'Odisha', '751001', 'India', TRUE),
  (16, 12, 'Office', 'Tower D, Tech Park', 'Floor 10', 'Bhubaneswar', 'Odisha', '751007', 'India', FALSE);

insert into shop.coupons (code, description, discount_pct, min_order_amt, valid_from, valid_to, is_active) values
  ('WELCOME10',  '10% off your order',      10.00,    0.00, '2026-01-01', '2027-12-31', TRUE),
  ('FESTIVE20',  'Festive season 20% off',  20.00, 5000.00, '2026-10-01', '2027-01-31', TRUE),
  ('BOOKWORM15', '15% off for readers',     15.00,  500.00, '2026-01-01', '2027-06-30', TRUE),
  ('SUMMER25',   'Expired summer sale',     25.00, 1000.00, '2026-04-01', '2026-06-30', TRUE);

insert into shop.products (product_id, sku, name, description, category_id, supplier_id, unit_price, stock_qty, reorder_level, is_active) values
  (1, 'MOB-001', 'Nova X5 Smartphone 128GB', '6.5" AMOLED, 50MP camera, 5000mAh battery', 2, 2, 18999.00, 61, 10, TRUE),
  (2, 'MOB-002', 'Pixelite 7a 256GB', 'Flagship camera, clean Android, 5 years of updates', 2, 2, 32999.00, 13, 10, TRUE),
  (3, 'MOB-003', 'FastCharge 65W USB-C Adapter', 'GaN charger compatible with phones and laptops', 2, 1, 1499.00, 21, 10, TRUE),
  (4, 'LAP-001', 'AeroBook 14 Ultrabook i5', '14" FHD, 16GB RAM, 512GB SSD, 1.3 kg', 3, 2, 58990.00, 88, 10, TRUE),
  (5, 'LAP-002', 'ProBook 15 Ryzen 7', '15.6" 144Hz, 16GB RAM, 1TB SSD', 3, 2, 72990.00, 10, 10, TRUE),
  (6, 'AUD-001', 'BassPods Wireless Earbuds', 'ANC, 30h battery, IPX4', 4, 1, 2999.00, 30, 10, TRUE),
  (7, 'AUD-002', 'StudioMax Over-ear Headphones', 'Hi-res audio, 40h playback', 4, 1, 7499.00, 47, 10, TRUE),
  (8, 'AUD-003', 'BoomBox Mini Bluetooth Speaker', 'Portable, waterproof, 12h playback', 4, 1, 1999.00, 37, 10, TRUE),
  (9, 'FSH-001', 'Classic Cotton Crew T-Shirt', '100% cotton, regular fit', 5, 3, 499.00, 89, 10, TRUE),
  (10, 'FSH-002', 'Slim Fit Denim Jeans', 'Stretch denim, mid-rise', 5, 3, 1599.00, 32, 10, TRUE),
  (11, 'FSH-003', 'Hooded Winter Jacket', 'Water-resistant, insulated', 5, 3, 3499.00, 10, 10, TRUE),
  (12, 'FTW-001', 'RunFlex Running Shoes', 'Lightweight mesh, cushioned sole', 6, 3, 2799.00, 38, 10, TRUE),
  (13, 'FTW-002', 'Leather Formal Oxfords', 'Genuine leather, handcrafted', 6, 3, 3999.00, 84, 10, TRUE),
  (14, 'HOM-001', 'Non-stick Cookware Set (5 pc)', 'Induction compatible', 7, 4, 2499.00, 119, 10, TRUE),
  (15, 'HOM-002', 'Air Fryer 4.2L', '1500W, 8 presets', 7, 4, 5499.00, 16, 10, TRUE),
  (16, 'HOM-003', 'Steel Water Bottle 1L', 'Vacuum insulated, 24h cold', 7, 4, 699.00, 89, 10, TRUE),
  (17, 'BOK-001', 'Database System Concepts', 'Silberschatz, Korth, Sudarshan - 7th edition', 8, 5, 899.00, 118, 10, TRUE),
  (18, 'BOK-002', 'Clean Code', 'A handbook of agile software craftsmanship', 8, 5, 649.00, 57, 10, TRUE),
  (19, 'BOK-003', 'Designing Data-Intensive Applications', 'Martin Kleppmann', 8, 5, 1199.00, 75, 10, TRUE),
  (20, 'SPT-001', 'Yoga Mat 6mm', 'Anti-slip, with carry strap', 9, 4, 799.00, 89, 10, TRUE),
  (21, 'SPT-002', 'Adjustable Dumbbells 20kg', 'Pair, chrome plated', 9, 4, 3299.00, 11, 10, TRUE),
  (22, 'SPT-003', 'Badminton Racquet Pro', 'Carbon fibre, strung', 9, 4, 1899.00, 55, 10, TRUE);

-- Opening stock entries
insert into shop.inventory_log (product_id, change_qty, reason, actor, created_at)
select product_id, stock_qty, 'RESTOCK', 'seed', '2026-06-25 10:00:00' from shop.products;

-- Orders: inserted as PENDING; triggers check and decrement stock for every line
insert into shop.orders (order_id, customer_id, shipping_address_id, order_date, status, coupon_code) values
  (1, 2, 2, '2026-07-07 02:23:41', 'PENDING', NULL),
  (2, 6, 7, '2026-07-13 11:19:41', 'PENDING', NULL),
  (3, 9, 12, '2026-07-15 05:25:10', 'PENDING', NULL),
  (4, 7, 9, '2026-07-24 00:01:27', 'PENDING', NULL),
  (5, 7, 9, '2026-07-25 05:43:55', 'PENDING', NULL),
  (6, 9, 12, '2026-07-25 18:47:19', 'PENDING', 'WELCOME10'),
  (7, 12, 15, '2026-07-31 17:04:06', 'PENDING', NULL),
  (8, 1, 1, '2026-08-18 18:18:35', 'PENDING', 'WELCOME10'),
  (9, 8, 10, '2026-08-18 23:40:13', 'PENDING', 'WELCOME10'),
  (10, 11, 14, '2026-08-20 07:55:12', 'PENDING', NULL),
  (11, 8, 10, '2026-08-21 11:56:08', 'PENDING', NULL),
  (12, 4, 5, '2026-08-24 03:53:59', 'PENDING', 'WELCOME10'),
  (13, 11, 14, '2026-08-25 02:32:25', 'PENDING', 'WELCOME10'),
  (14, 12, 15, '2026-08-25 22:39:57', 'PENDING', NULL),
  (15, 6, 8, '2026-08-29 11:01:24', 'PENDING', NULL),
  (16, 8, 10, '2026-09-03 00:59:47', 'PENDING', NULL),
  (17, 6, 7, '2026-09-07 21:36:15', 'PENDING', NULL),
  (18, 11, 14, '2026-09-09 17:23:42', 'PENDING', NULL),
  (19, 9, 12, '2026-09-11 14:33:53', 'PENDING', NULL),
  (20, 4, 5, '2026-09-13 19:08:26', 'PENDING', NULL),
  (21, 4, 5, '2026-09-16 00:32:37', 'PENDING', NULL),
  (22, 10, 13, '2026-09-22 11:25:26', 'PENDING', 'WELCOME10'),
  (23, 9, 11, '2026-09-25 01:08:20', 'PENDING', NULL),
  (24, 1, 1, '2026-09-29 16:29:33', 'PENDING', NULL),
  (25, 10, 13, '2026-09-30 22:57:16', 'PENDING', 'WELCOME10'),
  (26, 3, 3, '2026-10-01 22:58:11', 'PENDING', NULL),
  (27, 10, 13, '2026-10-05 20:50:24', 'PENDING', NULL),
  (28, 9, 12, '2026-10-06 07:03:17', 'PENDING', NULL),
  (29, 1, 1, '2026-10-07 18:04:30', 'PENDING', NULL),
  (30, 3, 3, '2026-10-08 06:54:49', 'PENDING', NULL),
  (31, 4, 5, '2026-10-09 20:48:25', 'PENDING', NULL),
  (32, 3, 4, '2026-10-11 15:30:03', 'PENDING', NULL),
  (33, 3, 3, '2026-10-12 17:16:20', 'PENDING', 'WELCOME10'),
  (34, 4, 5, '2026-10-13 08:36:07', 'PENDING', NULL),
  (35, 11, 14, '2026-10-13 16:58:06', 'PENDING', NULL),
  (36, 5, 6, '2026-10-13 17:16:58', 'PENDING', NULL),
  (37, 10, 13, '2026-10-19 10:00:19', 'PENDING', NULL),
  (38, 7, 9, '2026-10-19 18:01:30', 'PENDING', NULL),
  (39, 1, 1, '2026-10-21 01:06:48', 'PENDING', 'FESTIVE20'),
  (40, 11, 14, '2026-10-22 19:50:38', 'PENDING', NULL),
  (41, 10, 13, '2026-10-23 05:43:02', 'PENDING', 'FESTIVE20'),
  (42, 2, 2, '2026-10-23 09:11:33', 'PENDING', 'WELCOME10'),
  (43, 12, 15, '2026-10-24 22:41:01', 'PENDING', NULL),
  (44, 11, 14, '2026-10-25 05:26:47', 'PENDING', 'FESTIVE20'),
  (45, 3, 3, '2026-10-26 08:40:31', 'PENDING', NULL),
  (46, 2, 2, '2026-10-26 23:52:53', 'PENDING', NULL),
  (47, 2, 2, '2026-10-27 16:44:35', 'PENDING', 'FESTIVE20'),
  (48, 9, 11, '2026-10-28 14:21:34', 'PENDING', NULL),
  (49, 3, 3, '2026-11-01 10:30:15', 'PENDING', NULL),
  (50, 3, 3, '2026-11-01 17:09:48', 'PENDING', NULL),
  (51, 9, 11, '2026-11-06 02:39:42', 'PENDING', NULL),
  (52, 6, 8, '2026-11-06 19:22:33', 'PENDING', NULL),
  (53, 9, 12, '2026-11-07 15:08:15', 'PENDING', NULL),
  (54, 12, 15, '2026-11-12 02:28:22', 'PENDING', NULL),
  (55, 8, 10, '2026-11-12 07:34:17', 'PENDING', NULL),
  (56, 12, 15, '2026-11-21 10:08:49', 'PENDING', NULL),
  (57, 8, 10, '2026-11-22 01:38:10', 'PENDING', NULL),
  (58, 5, 6, '2026-11-22 03:54:45', 'PENDING', NULL),
  (59, 2, 2, '2026-11-22 10:38:45', 'PENDING', 'FESTIVE20'),
  (60, 1, 1, '2026-11-23 17:06:35', 'PENDING', 'WELCOME10'),
  (61, 2, 2, '2026-11-23 19:44:53', 'PENDING', NULL),
  (62, 3, 4, '2026-11-24 07:52:11', 'PENDING', NULL),
  (63, 2, 2, '2026-11-25 02:02:14', 'PENDING', NULL),
  (64, 4, 5, '2026-11-25 07:26:23', 'PENDING', NULL),
  (65, 7, 9, '2026-11-26 19:55:00', 'PENDING', 'WELCOME10'),
  (66, 5, 6, '2026-11-29 00:46:22', 'PENDING', NULL),
  (67, 1, 1, '2026-11-29 16:48:35', 'PENDING', 'WELCOME10'),
  (68, 7, 9, '2026-11-30 08:35:29', 'PENDING', NULL),
  (69, 1, 1, '2026-12-02 14:41:15', 'PENDING', 'WELCOME10'),
  (70, 11, 14, '2026-12-05 05:08:38', 'PENDING', 'FESTIVE20'),
  (71, 5, 6, '2026-12-06 20:44:09', 'PENDING', NULL),
  (72, 7, 9, '2026-12-07 16:20:23', 'PENDING', NULL),
  (73, 2, 2, '2026-12-08 02:05:47', 'PENDING', NULL),
  (74, 5, 6, '2026-12-09 21:31:59', 'PENDING', 'FESTIVE20'),
  (75, 9, 11, '2026-12-10 01:29:40', 'PENDING', NULL),
  (76, 10, 13, '2026-12-14 08:39:38', 'PENDING', NULL),
  (77, 1, 1, '2026-12-15 22:46:31', 'PENDING', NULL),
  (78, 3, 3, '2026-12-17 15:52:18', 'PENDING', NULL);

insert into shop.order_items (order_id, product_id, quantity, unit_price) values
  (1, 8, 2, 1999.00),
  (1, 9, 1, 499.00),
  (1, 22, 1, 1899.00),
  (2, 15, 1, 5499.00),
  (2, 14, 1, 2499.00),
  (2, 2, 1, 32999.00),
  (3, 5, 1, 72990.00),
  (3, 12, 1, 2799.00),
  (4, 20, 2, 799.00),
  (4, 8, 2, 1999.00),
  (4, 17, 2, 899.00),
  (5, 18, 1, 649.00),
  (6, 13, 1, 3999.00),
  (7, 17, 1, 899.00),
  (7, 6, 1, 2999.00),
  (8, 21, 2, 3299.00),
  (9, 18, 1, 649.00),
  (10, 17, 1, 899.00),
  (10, 16, 1, 699.00),
  (11, 14, 2, 2499.00),
  (11, 18, 1, 649.00),
  (12, 19, 2, 1199.00),
  (12, 20, 1, 799.00),
  (13, 11, 1, 3499.00),
  (13, 3, 1, 1499.00),
  (13, 8, 1, 1999.00),
  (14, 3, 1, 1499.00),
  (14, 22, 1, 1899.00),
  (15, 18, 1, 649.00),
  (15, 17, 2, 899.00),
  (16, 22, 1, 1899.00),
  (16, 13, 2, 3999.00),
  (17, 20, 1, 799.00),
  (17, 9, 1, 499.00),
  (18, 20, 1, 799.00),
  (18, 11, 1, 3499.00),
  (19, 1, 1, 18999.00),
  (19, 20, 2, 799.00),
  (19, 11, 1, 3499.00),
  (20, 2, 1, 32999.00),
  (20, 14, 1, 2499.00),
  (21, 19, 1, 1199.00),
  (22, 15, 1, 5499.00),
  (22, 22, 1, 1899.00),
  (23, 2, 1, 32999.00),
  (24, 2, 1, 32999.00),
  (25, 15, 1, 5499.00),
  (26, 9, 2, 499.00),
  (27, 17, 1, 899.00),
  (27, 6, 1, 2999.00),
  (28, 5, 1, 72990.00),
  (28, 21, 2, 3299.00),
  (29, 10, 1, 1599.00),
  (30, 14, 2, 2499.00),
  (31, 19, 1, 1199.00),
  (31, 1, 1, 18999.00),
  (31, 22, 1, 1899.00),
  (32, 22, 2, 1899.00),
  (33, 13, 1, 3999.00),
  (33, 9, 1, 499.00),
  (34, 22, 1, 1899.00),
  (34, 13, 1, 3999.00),
  (35, 15, 1, 5499.00),
  (35, 11, 1, 3499.00),
  (36, 16, 1, 699.00),
  (36, 4, 1, 58990.00),
  (37, 7, 1, 7499.00),
  (38, 9, 1, 499.00),
  (38, 3, 1, 1499.00),
  (39, 5, 1, 72990.00),
  (40, 9, 1, 499.00),
  (41, 1, 1, 18999.00),
  (42, 11, 1, 3499.00),
  (43, 18, 2, 649.00),
  (43, 9, 2, 499.00),
  (43, 19, 1, 1199.00),
  (44, 12, 2, 2799.00),
  (45, 9, 2, 499.00),
  (45, 2, 1, 32999.00),
  (45, 4, 1, 58990.00),
  (46, 19, 1, 1199.00),
  (47, 14, 1, 2499.00),
  (47, 21, 2, 3299.00),
  (48, 15, 1, 5499.00),
  (48, 14, 1, 2499.00),
  (49, 12, 1, 2799.00),
  (49, 7, 1, 7499.00),
  (50, 18, 1, 649.00),
  (50, 14, 1, 2499.00),
  (51, 9, 2, 499.00),
  (52, 15, 1, 5499.00),
  (53, 11, 2, 3499.00),
  (53, 15, 1, 5499.00),
  (53, 20, 2, 799.00),
  (54, 15, 1, 5499.00),
  (54, 1, 1, 18999.00),
  (55, 13, 1, 3999.00),
  (56, 17, 1, 899.00),
  (56, 20, 1, 799.00),
  (56, 10, 1, 1599.00),
  (57, 14, 1, 2499.00),
  (58, 20, 1, 799.00),
  (58, 7, 1, 7499.00),
  (59, 5, 1, 72990.00),
  (60, 22, 1, 1899.00),
  (61, 8, 2, 1999.00),
  (61, 6, 1, 2999.00),
  (62, 16, 2, 699.00),
  (62, 7, 1, 7499.00),
  (63, 16, 1, 699.00),
  (64, 20, 2, 799.00),
  (64, 2, 1, 32999.00),
  (64, 3, 1, 1499.00),
  (65, 3, 1, 1499.00),
  (65, 16, 2, 699.00),
  (66, 19, 1, 1199.00),
  (67, 8, 1, 1999.00),
  (68, 4, 1, 58990.00),
  (69, 18, 1, 649.00),
  (69, 14, 1, 2499.00),
  (70, 15, 1, 5499.00),
  (70, 17, 2, 899.00),
  (71, 9, 2, 499.00),
  (71, 17, 2, 899.00),
  (72, 21, 1, 3299.00),
  (72, 15, 1, 5499.00),
  (73, 2, 1, 32999.00),
  (73, 16, 1, 699.00),
  (74, 21, 1, 3299.00),
  (74, 17, 1, 899.00),
  (74, 1, 1, 18999.00),
  (75, 14, 1, 2499.00),
  (76, 16, 1, 699.00),
  (76, 1, 1, 18999.00),
  (77, 15, 1, 5499.00),
  (77, 14, 1, 2499.00),
  (77, 2, 1, 32999.00),
  (78, 1, 1, 18999.00),
  (78, 6, 1, 2999.00);

-- Compute order totals (same pricing rules as fn_quote_cart), in one statement
-- so the total = subtotal - discount + tax + shipping CHECK always holds.
with sub as (
    select o.order_id,
           x.sub,
           round(x.sub * coalesce(cp.discount_pct, 0) / 100, 2) as disc
      from shop.orders o
      join (select order_id, sum(line_total) as sub from shop.order_items group by order_id) x
        on x.order_id = o.order_id
      left join shop.coupons cp on cp.code = o.coupon_code
), priced as (
    select order_id, sub, disc,
           round((sub - disc) * 0.18, 2)                    as tax,
           case when sub - disc >= 999 then 0 else 49 end   as ship
      from sub
)
update shop.orders o
   set subtotal = p.sub, discount = p.disc, tax = p.tax, shipping_fee = p.ship,
       total = p.sub - p.disc + p.tax + p.ship
  from priced p
 where p.order_id = o.order_id;

-- Payments
insert into shop.payments (order_id, method, amount, status) values
  (1, 'NETBANKING', 0, 'PENDING'),
  (2, 'CARD', 0, 'PENDING'),
  (3, 'CARD', 0, 'PENDING'),
  (4, 'NETBANKING', 0, 'PENDING'),
  (5, 'NETBANKING', 0, 'PENDING'),
  (6, 'CARD', 0, 'PENDING'),
  (7, 'NETBANKING', 0, 'PENDING'),
  (8, 'UPI', 0, 'PENDING'),
  (9, 'CARD', 0, 'PENDING'),
  (10, 'COD', 0, 'PENDING'),
  (11, 'UPI', 0, 'PENDING'),
  (12, 'CARD', 0, 'PENDING'),
  (13, 'UPI', 0, 'PENDING'),
  (14, 'COD', 0, 'PENDING'),
  (15, 'NETBANKING', 0, 'PENDING'),
  (16, 'CARD', 0, 'PENDING'),
  (17, 'COD', 0, 'PENDING'),
  (18, 'COD', 0, 'PENDING'),
  (19, 'CARD', 0, 'PENDING'),
  (20, 'NETBANKING', 0, 'PENDING'),
  (21, 'CARD', 0, 'PENDING'),
  (22, 'COD', 0, 'PENDING'),
  (23, 'NETBANKING', 0, 'PENDING'),
  (24, 'CARD', 0, 'PENDING'),
  (25, 'CARD', 0, 'PENDING'),
  (26, 'UPI', 0, 'PENDING'),
  (27, 'UPI', 0, 'PENDING'),
  (28, 'UPI', 0, 'PENDING'),
  (29, 'UPI', 0, 'PENDING'),
  (30, 'CARD', 0, 'PENDING'),
  (31, 'UPI', 0, 'PENDING'),
  (32, 'CARD', 0, 'PENDING'),
  (33, 'UPI', 0, 'PENDING'),
  (34, 'UPI', 0, 'PENDING'),
  (35, 'NETBANKING', 0, 'PENDING'),
  (36, 'NETBANKING', 0, 'PENDING'),
  (37, 'CARD', 0, 'PENDING'),
  (38, 'CARD', 0, 'PENDING'),
  (39, 'CARD', 0, 'PENDING'),
  (40, 'UPI', 0, 'PENDING'),
  (41, 'COD', 0, 'PENDING'),
  (42, 'COD', 0, 'PENDING'),
  (43, 'UPI', 0, 'PENDING'),
  (44, 'COD', 0, 'PENDING'),
  (45, 'CARD', 0, 'PENDING'),
  (46, 'CARD', 0, 'PENDING'),
  (47, 'UPI', 0, 'PENDING'),
  (48, 'UPI', 0, 'PENDING'),
  (49, 'COD', 0, 'PENDING'),
  (50, 'COD', 0, 'PENDING'),
  (51, 'NETBANKING', 0, 'PENDING'),
  (52, 'CARD', 0, 'PENDING'),
  (53, 'COD', 0, 'PENDING'),
  (54, 'UPI', 0, 'PENDING'),
  (55, 'CARD', 0, 'PENDING'),
  (56, 'UPI', 0, 'PENDING'),
  (57, 'UPI', 0, 'PENDING'),
  (58, 'COD', 0, 'PENDING'),
  (59, 'COD', 0, 'PENDING'),
  (60, 'CARD', 0, 'PENDING'),
  (61, 'UPI', 0, 'PENDING'),
  (62, 'UPI', 0, 'PENDING'),
  (63, 'NETBANKING', 0, 'PENDING'),
  (64, 'UPI', 0, 'PENDING'),
  (65, 'COD', 0, 'PENDING'),
  (66, 'NETBANKING', 0, 'PENDING'),
  (67, 'NETBANKING', 0, 'PENDING'),
  (68, 'CARD', 0, 'PENDING'),
  (69, 'CARD', 0, 'PENDING'),
  (70, 'UPI', 0, 'PENDING'),
  (71, 'UPI', 0, 'PENDING'),
  (72, 'COD', 0, 'PENDING'),
  (73, 'CARD', 0, 'PENDING'),
  (74, 'CARD', 0, 'PENDING'),
  (75, 'CARD', 0, 'PENDING'),
  (76, 'COD', 0, 'PENDING'),
  (77, 'COD', 0, 'PENDING'),
  (78, 'COD', 0, 'PENDING');

update shop.payments p set amount = o.total from shop.orders o where o.order_id = p.order_id;
update shop.payments p
   set status = 'SUCCESS', txn_ref = 'TXN' || lpad(p.order_id::text, 8, '0'), paid_at = o.order_date
  from shop.orders o
 where o.order_id = p.order_id and p.method <> 'COD';

-- Walk every order through its life-cycle (fires the state-machine, audit and restock triggers)
update shop.orders set status = 'CONFIRMED' where order_id in (1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32, 33, 34, 35, 36, 37, 38, 39, 40, 41, 42, 43, 44, 45, 46, 47, 48, 49, 51, 52, 53, 54, 55, 56, 57, 58, 59, 60, 61, 62, 63, 64, 65, 66, 67, 68, 69, 70, 71, 72, 73, 74, 75);
update shop.orders set status = 'CANCELLED' where order_id in (50);
update shop.orders set status = 'SHIPPED' where order_id in (1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32, 33, 34, 36, 37, 38, 39, 42, 43, 44, 45, 46, 47, 48, 49, 51, 52, 53, 54, 55, 56, 57, 58, 59, 60, 61, 62, 63, 64, 65, 66, 67, 68, 69, 70, 71, 72);
update shop.orders set status = 'CANCELLED' where order_id in (12, 35, 40, 41);
update shop.orders set status = 'DELIVERED' where order_id in (1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32, 33, 34, 36, 37, 38, 39, 42, 43, 44, 45, 46, 47, 48, 49, 51, 52, 53, 54, 55, 56, 57, 58, 59, 60, 61, 62, 63, 64, 65, 66, 67, 68, 69);

-- Back-date the audit trail so the timeline looks realistic
update shop.order_status_history h
   set changed_by = case when h.old_status is null then 'customer' else 'admin' end,
       changed_at = case h.new_status
                      when 'PENDING'   then o.order_date
                      when 'CONFIRMED' then o.order_date + interval '3 hours'
                      when 'SHIPPED'   then o.order_date + interval '1 day'
                      when 'DELIVERED' then o.order_date + interval '4 days'
                      when 'CANCELLED' then o.order_date + interval '6 hours'
                    end
  from shop.orders o
 where o.order_id = h.order_id;

update shop.inventory_log l
   set created_at = case when l.reason = 'SALE' then o.order_date else o.order_date + interval '6 hours' end,
       actor      = case when l.reason = 'SALE' then 'customer' else 'admin' end
  from shop.orders o
 where o.order_id = l.ref_order_id;

update shop.orders set updated_at = order_date + interval '4 days' where status = 'DELIVERED';
update shop.orders set updated_at = order_date + interval '1 day'  where status = 'SHIPPED';

insert into shop.shipments (order_id, carrier, tracking_no, shipped_at, delivered_at)
select order_id,
       (array['BlueDart', 'Delhivery', 'Ekart'])[1 + order_id % 3],
       'TRK' || lpad(order_id::text, 9, '0'),
       order_date + interval '1 day',
       case when status = 'DELIVERED' then order_date + interval '4 days' end
  from shop.orders where status in ('SHIPPED', 'DELIVERED');

update shop.payments p
   set status = 'SUCCESS', txn_ref = 'COD' || lpad(p.order_id::text, 8, '0'),
       paid_at = o.order_date + interval '4 days'
  from shop.orders o
 where o.order_id = p.order_id and p.method = 'COD' and o.status = 'DELIVERED';
update shop.payments p
   set status = case when p.status = 'SUCCESS' then 'REFUNDED' else 'FAILED' end::shop.payment_status
  from shop.orders o
 where o.order_id = p.order_id and o.status = 'CANCELLED';

-- Reviews (trigger verifies each reviewer received the product)
insert into shop.reviews (product_id, customer_id, rating, comment, created_at) values
  (8, 2, 5, 'Superb quality and fast delivery.', '2026-07-16 02:23:41'),
  (9, 2, 5, 'Loved it, highly recommend.', '2026-07-14 02:23:41'),
  (22, 2, 4, 'Good value for money.', '2026-07-13 02:23:41'),
  (15, 6, 5, 'Loved it, highly recommend.', '2026-07-22 11:19:41'),
  (2, 6, 3, 'Average. Does the job.', '2026-07-23 11:19:41'),
  (5, 9, 5, 'Excellent product, totally worth it!', '2026-07-23 05:25:10'),
  (20, 7, 2, 'Not satisfied with the quality.', '2026-08-01 00:01:27'),
  (8, 7, 3, 'Average. Does the job.', '2026-08-03 00:01:27'),
  (17, 7, 5, 'Loved it, highly recommend.', '2026-08-02 00:01:27'),
  (17, 12, 5, 'Excellent product, totally worth it!', '2026-08-08 17:04:06'),
  (6, 12, 5, 'Excellent product, totally worth it!', '2026-08-10 17:04:06'),
  (18, 8, 5, 'Loved it, highly recommend.', '2026-08-27 23:40:13'),
  (11, 11, 4, 'Works as expected.', '2026-09-01 02:32:25'),
  (3, 11, 3, 'Average. Does the job.', '2026-09-03 02:32:25'),
  (8, 11, 5, 'Superb quality and fast delivery.', '2026-09-04 02:32:25'),
  (3, 12, 4, 'Very good, minor issues.', '2026-09-02 22:39:57'),
  (22, 12, 4, 'Good value for money.', '2026-08-30 22:39:57'),
  (11, 9, 5, 'Excellent product, totally worth it!', '2026-09-17 14:33:53'),
  (2, 4, 5, 'Excellent product, totally worth it!', '2026-09-23 19:08:26'),
  (14, 4, 4, 'Good value for money.', '2026-09-19 19:08:26'),
  (19, 4, 4, 'Very good, minor issues.', '2026-09-26 00:32:37'),
  (15, 10, 4, 'Works as expected.', '2026-09-29 11:25:26'),
  (22, 10, 5, 'Loved it, highly recommend.', '2026-09-29 11:25:26'),
  (2, 1, 4, 'Good value for money.', '2026-10-07 16:29:33'),
  (6, 10, 5, 'Superb quality and fast delivery.', '2026-10-14 20:50:24'),
  (21, 9, 1, 'Stopped working after a week.', '2026-10-13 07:03:17'),
  (10, 1, 4, 'Very good, minor issues.', '2026-10-14 18:04:30'),
  (14, 3, 4, 'Very good, minor issues.', '2026-10-18 06:54:49'),
  (1, 4, 4, 'Very good, minor issues.', '2026-10-16 20:48:25'),
  (22, 4, 5, 'Excellent product, totally worth it!', '2026-10-19 20:48:25'),
  (22, 3, 4, 'Works as expected.', '2026-10-21 15:30:03'),
  (13, 3, 5, 'Loved it, highly recommend.', '2026-10-17 17:16:20'),
  (9, 3, 5, 'Excellent product, totally worth it!', '2026-10-20 17:16:20'),
  (13, 4, 4, 'Good value for money.', '2026-10-18 08:36:07'),
  (9, 7, 3, 'Okay product, packaging could be better.', '2026-10-26 18:01:30'),
  (3, 7, 5, 'Superb quality and fast delivery.', '2026-10-27 18:01:30'),
  (5, 1, 5, 'Superb quality and fast delivery.', '2026-10-26 01:06:48'),
  (11, 2, 5, 'Loved it, highly recommend.', '2026-10-29 09:11:33'),
  (18, 12, 1, 'Stopped working after a week.', '2026-11-02 22:41:01'),
  (19, 2, 5, 'Loved it, highly recommend.', '2026-11-03 23:52:53'),
  (14, 2, 5, 'Superb quality and fast delivery.', '2026-11-02 16:44:35'),
  (15, 9, 4, 'Very good, minor issues.', '2026-11-06 14:21:34'),
  (14, 9, 4, 'Works as expected.', '2026-11-05 14:21:34'),
  (20, 9, 5, 'Excellent product, totally worth it!', '2026-11-15 15:08:15'),
  (1, 12, 5, 'Superb quality and fast delivery.', '2026-11-20 02:28:22'),
  (13, 8, 4, 'Good value for money.', '2026-11-21 07:34:17'),
  (20, 12, 4, 'Works as expected.', '2026-11-29 10:08:49'),
  (14, 8, 5, 'Excellent product, totally worth it!', '2026-11-29 01:38:10'),
  (20, 5, 5, 'Excellent product, totally worth it!', '2026-11-30 03:54:45'),
  (7, 5, 5, 'Superb quality and fast delivery.', '2026-12-02 03:54:45'),
  (5, 2, 1, 'Stopped working after a week.', '2026-11-29 10:38:45'),
  (7, 3, 4, 'Very good, minor issues.', '2026-12-04 07:52:11'),
  (16, 2, 4, 'Very good, minor issues.', '2026-11-30 02:02:14'),
  (20, 4, 5, 'Loved it, highly recommend.', '2026-12-01 07:26:23'),
  (16, 7, 4, 'Very good, minor issues.', '2026-12-05 19:55:00'),
  (19, 5, 5, 'Loved it, highly recommend.', '2026-12-05 00:46:22'),
  (4, 7, 5, 'Loved it, highly recommend.', '2026-12-06 08:35:29');

-- A few carts in progress
insert into shop.cart_items (customer_id, product_id, quantity) values
  (1, 6, 1), (1, 17, 1), (4, 14, 1), (7, 20, 2);

-- Identity columns: continue after the explicit ids used above
select setval(pg_get_serial_sequence('shop.admins', 'admin_id'), (select max(admin_id) from shop.admins));
select setval(pg_get_serial_sequence('shop.categories', 'category_id'), (select max(category_id) from shop.categories));
select setval(pg_get_serial_sequence('shop.suppliers', 'supplier_id'), (select max(supplier_id) from shop.suppliers));
select setval(pg_get_serial_sequence('shop.customers', 'customer_id'), (select max(customer_id) from shop.customers));
select setval(pg_get_serial_sequence('shop.addresses', 'address_id'), (select max(address_id) from shop.addresses));
select setval(pg_get_serial_sequence('shop.products', 'product_id'), (select max(product_id) from shop.products));
select setval(pg_get_serial_sequence('shop.orders', 'order_id'), (select max(order_id) from shop.orders));
select setval(pg_get_serial_sequence('shop.payments', 'payment_id'), (select max(payment_id) from shop.payments));
select setval(pg_get_serial_sequence('shop.shipments', 'shipment_id'), (select max(shipment_id) from shop.shipments));
select setval(pg_get_serial_sequence('shop.reviews', 'review_id'), (select max(review_id) from shop.reviews));

-- Build the analytics snapshot
select shop.refresh_analytics();
