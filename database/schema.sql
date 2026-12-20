CREATE DATABASE IF NOT EXISTS sewa_camping
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE sewa_camping;

CREATE TABLE IF NOT EXISTS staff_users (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    username VARCHAR(60) NOT NULL UNIQUE,
    password_hash VARCHAR(255) NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS api_tokens (
    token_hash CHAR(64) PRIMARY KEY,
    staff_user_id BIGINT UNSIGNED NOT NULL,
    expires_at DATETIME NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_api_tokens_staff
      FOREIGN KEY (staff_user_id) REFERENCES staff_users(id) ON DELETE CASCADE,
    INDEX idx_api_tokens_expiry (expires_at)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS equipment (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    name VARCHAR(120) NOT NULL,
    category ENUM('tent', 'bag', 'stove', 'other') NOT NULL,
    total_stock INT UNSIGNED NOT NULL,
    capacity_value DECIMAL(8, 2) NULL,
    capacity_unit VARCHAR(30) NULL,
    is_active TINYINT(1) NOT NULL DEFAULT 1,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    INDEX idx_equipment_active (is_active, name)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS rentals (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    renter_name VARCHAR(120) NOT NULL,
    phone VARCHAR(30) NOT NULL,
    pickup_date DATE NOT NULL,
    return_date DATE NOT NULL,
    status ENUM('reserved', 'collected', 'returned', 'cancelled') NOT NULL DEFAULT 'reserved',
    created_by BIGINT UNSIGNED NOT NULL,
    returned_at DATETIME NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT fk_rentals_staff
      FOREIGN KEY (created_by) REFERENCES staff_users(id),
    CONSTRAINT chk_rental_date_order CHECK (return_date >= pickup_date),
    INDEX idx_rentals_dates_status (status, pickup_date, return_date),
    INDEX idx_rentals_phone (phone)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS rental_items (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    rental_id BIGINT UNSIGNED NOT NULL,
    equipment_id BIGINT UNSIGNED NOT NULL,
    quantity INT UNSIGNED NOT NULL,
    CONSTRAINT fk_rental_items_rental
      FOREIGN KEY (rental_id) REFERENCES rentals(id),
    CONSTRAINT fk_rental_items_equipment
      FOREIGN KEY (equipment_id) REFERENCES equipment(id),
    CONSTRAINT uq_rental_equipment UNIQUE (rental_id, equipment_id),
    CONSTRAINT chk_rental_item_quantity CHECK (quantity > 0),
    INDEX idx_rental_items_equipment (equipment_id)
) ENGINE=InnoDB;
