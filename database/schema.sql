-- =====================================================================
-- Cơ sở dữ liệu MySQL 8.0: Website Đặt Tour Du Lịch Tích Hợp Chatbot
-- Đáp ứng PI 2.1 (ERD) và PI 3.1 (CSDL MySQL)
-- =====================================================================

CREATE DATABASE IF NOT EXISTS tour_booking_db
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE tour_booking_db;

CREATE TABLE IF NOT EXISTS users (
  id INT AUTO_INCREMENT PRIMARY KEY,
  full_name VARCHAR(150) NOT NULL,
  email VARCHAR(150) NOT NULL UNIQUE,
  password_hash VARCHAR(255) NOT NULL,
  phone VARCHAR(20) NOT NULL,
  address VARCHAR(255) NULL,
  role VARCHAR(20) NOT NULL DEFAULT 'CUSTOMER',
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS destinations (
  id INT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(120) NOT NULL,
  slug VARCHAR(140) NOT NULL UNIQUE,
  region VARCHAR(50) NOT NULL,
  description TEXT NULL,
  image_url VARCHAR(500) NULL,
  is_active TINYINT(1) NOT NULL DEFAULT 1
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS tours (
  id INT AUTO_INCREMENT PRIMARY KEY,
  destination_id INT NOT NULL,
  code VARCHAR(40) NOT NULL UNIQUE,
  title VARCHAR(255) NOT NULL,
  slug VARCHAR(280) NOT NULL UNIQUE,
  duration_days INT NOT NULL,
  duration_nights INT NOT NULL,
  base_price DECIMAL(15,2) NOT NULL,
  departure_location VARCHAR(120) NOT NULL DEFAULT 'Hà Nội',
  transport VARCHAR(120) NOT NULL DEFAULT 'Máy bay / Xe du lịch',
  summary TEXT NULL,
  highlights TEXT NULL,
  included_services TEXT NULL,
  excluded_services TEXT NULL,
  policy TEXT NULL,
  itinerary_pdf_url VARCHAR(500) NULL,
  average_rating DECIMAL(3,2) NOT NULL DEFAULT 0.00,
  review_count INT NOT NULL DEFAULT 0,
  is_featured TINYINT(1) NOT NULL DEFAULT 0,
  status VARCHAR(20) NOT NULL DEFAULT 'ACTIVE',
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT chk_tours_price_duration CHECK (base_price > 0 AND duration_days >= 1 AND duration_nights >= 0 AND duration_nights <= duration_days),
  CONSTRAINT fk_tours_destination FOREIGN KEY (destination_id) REFERENCES destinations(id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS tour_images (
  id INT AUTO_INCREMENT PRIMARY KEY,
  tour_id INT NOT NULL,
  image_url VARCHAR(500) NOT NULL,
  caption VARCHAR(255) NULL,
  is_primary TINYINT(1) NOT NULL DEFAULT 0,
  sort_order INT NOT NULL DEFAULT 0,
  CONSTRAINT fk_tour_images_tour FOREIGN KEY (tour_id) REFERENCES tours(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS tour_itineraries (
  id INT AUTO_INCREMENT PRIMARY KEY,
  tour_id INT NOT NULL,
  day_number INT NOT NULL,
  title VARCHAR(255) NOT NULL,
  description TEXT NOT NULL,
  CONSTRAINT fk_tour_itineraries_tour FOREIGN KEY (tour_id) REFERENCES tours(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS departures (
  id INT AUTO_INCREMENT PRIMARY KEY,
  tour_id INT NOT NULL,
  departure_date DATE NOT NULL,
  return_date DATE NOT NULL,
  price DECIMAL(15,2) NOT NULL,
  max_seats INT NOT NULL,
  available_seats INT NOT NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'OPEN',
  INDEX idx_departures_tour_date (tour_id, departure_date),
  CONSTRAINT chk_departures_seats CHECK (price > 0 AND max_seats > 0 AND available_seats >= 0 AND available_seats <= max_seats AND return_date >= departure_date),
  CONSTRAINT fk_departures_tour FOREIGN KEY (tour_id) REFERENCES tours(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS promotions (
  id INT AUTO_INCREMENT PRIMARY KEY,
  code VARCHAR(50) NOT NULL UNIQUE,
  name VARCHAR(150) NOT NULL,
  description TEXT NULL,
  discount_type VARCHAR(20) NOT NULL DEFAULT 'PERCENT',
  discount_value DECIMAL(15,2) NOT NULL,
  max_discount_amount DECIMAL(15,2) NULL,
  min_order_amount DECIMAL(15,2) NOT NULL DEFAULT 0,
  start_date DATETIME NOT NULL,
  end_date DATETIME NOT NULL,
  usage_limit INT NOT NULL DEFAULT 100,
  used_count INT NOT NULL DEFAULT 0,
  is_active TINYINT(1) NOT NULL DEFAULT 1
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS bookings (
  id INT AUTO_INCREMENT PRIMARY KEY,
  booking_code VARCHAR(40) NOT NULL UNIQUE,
  user_id INT NOT NULL,
  departure_id INT NOT NULL,
  promotion_id INT NULL,
  num_guests INT NOT NULL,
  unit_price DECIMAL(15,2) NOT NULL,
  total_amount DECIMAL(15,2) NOT NULL,
  discount_amount DECIMAL(15,2) NOT NULL DEFAULT 0,
  final_amount DECIMAL(15,2) NOT NULL,
  contact_name VARCHAR(150) NOT NULL,
  contact_phone VARCHAR(20) NOT NULL,
  contact_email VARCHAR(150) NOT NULL,
  note TEXT NULL,
  booking_status VARCHAR(20) NOT NULL DEFAULT 'PENDING',
  refund_status VARCHAR(25) NOT NULL DEFAULT 'NONE',
  cancel_reason VARCHAR(500) NULL,
  cancelled_at DATETIME NULL,
  reminder_sent TINYINT(1) NOT NULL DEFAULT 0,
  expires_at DATETIME NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_bookings_user (user_id),
  INDEX idx_bookings_status_expires (booking_status, expires_at),
  CONSTRAINT fk_bookings_user FOREIGN KEY (user_id) REFERENCES users(id),
  CONSTRAINT fk_bookings_departure FOREIGN KEY (departure_id) REFERENCES departures(id),
  CONSTRAINT fk_bookings_promotion FOREIGN KEY (promotion_id) REFERENCES promotions(id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS payments (
  id INT AUTO_INCREMENT PRIMARY KEY,
  booking_id INT NOT NULL,
  payment_method VARCHAR(30) NOT NULL DEFAULT 'VNPAY',
  amount DECIMAL(15,2) NOT NULL,
  vnp_txn_ref VARCHAR(60) NOT NULL UNIQUE,
  vnp_transaction_no VARCHAR(60) NULL,
  vnp_bank_code VARCHAR(30) NULL,
  vnp_response_code VARCHAR(20) NULL,
  payment_status VARCHAR(20) NOT NULL DEFAULT 'PENDING',
  paid_at DATETIME NULL,
  raw_callback_data TEXT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_payments_booking FOREIGN KEY (booking_id) REFERENCES bookings(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS reviews (
  id INT AUTO_INCREMENT PRIMARY KEY,
  tour_id INT NOT NULL,
  user_id INT NOT NULL,
  booking_id INT NULL,
  rating INT NOT NULL,
  comment TEXT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT chk_reviews_rating CHECK (rating BETWEEN 1 AND 5),
  CONSTRAINT fk_reviews_tour FOREIGN KEY (tour_id) REFERENCES tours(id) ON DELETE CASCADE,
  CONSTRAINT fk_reviews_user FOREIGN KEY (user_id) REFERENCES users(id),
  CONSTRAINT fk_reviews_booking FOREIGN KEY (booking_id) REFERENCES bookings(id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS chat_sessions (
  id VARCHAR(64) PRIMARY KEY,
  user_id INT NULL,
  destination_slot VARCHAR(120) NULL,
  min_budget_slot DECIMAL(15,2) NULL,
  max_budget_slot DECIMAL(15,2) NULL,
  month_slot INT NULL,
  duration_days_slot INT NULL,
  guests_slot INT NULL,
  last_intent VARCHAR(50) NULL,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_chat_sessions_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS chat_messages (
  id INT AUTO_INCREMENT PRIMARY KEY,
  session_id VARCHAR(64) NOT NULL,
  sender VARCHAR(10) NOT NULL,
  message TEXT NOT NULL,
  detected_intent VARCHAR(50) NULL,
  extracted_entities_json TEXT NULL,
  recommended_tour_ids_json VARCHAR(500) NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_chat_messages_session FOREIGN KEY (session_id) REFERENCES chat_sessions(id) ON DELETE CASCADE
) ENGINE=InnoDB;
