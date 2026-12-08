CREATE DATABASE IF NOT EXISTS lostandfound;
USE lostandfound;

-- 1. Bảng Users (Account & Security)
CREATE TABLE IF NOT EXISTS users (
    id INT AUTO_INCREMENT PRIMARY KEY,
    email VARCHAR(255) NOT NULL UNIQUE,
    password_hash VARCHAR(255) NOT NULL,
    role ENUM('STUDENT', 'ADMIN') DEFAULT 'STUDENT',
    is_verified BOOLEAN DEFAULT FALSE,
    verification_token VARCHAR(255) NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- 2. Bảng Items (Declaring, Validation, Closure)
CREATE TABLE IF NOT EXISTS items (
    id INT AUTO_INCREMENT PRIMARY KEY,
    title VARCHAR(255) NOT NULL,
    category VARCHAR(100) NOT NULL,
    description TEXT NULL,
    type ENUM('LOST', 'FOUND') NOT NULL,
    location VARCHAR(255) NULL,
    item_date DATE NOT NULL,
    private_note TEXT NULL, -- Chỉ Admin xem được (dành cho đồ FOUND)
    status ENUM('PENDING', 'VALIDATED', 'TO_CORRECT', 'CLAIMED', 'RECOVERED', 'ARCHIVED', 'DELETED') DEFAULT 'PENDING',
    admin_feedback TEXT NULL, -- Lý do Admin yêu cầu chỉnh sửa (TO_CORRECT)
    delete_reason TEXT NULL, -- Lý do sinh viên xóa bài
    reminder_sent BOOLEAN DEFAULT FALSE,
    user_id INT NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

-- 3. Bảng Item Photos (Lost: 1 ảnh, Found: >= 2 ảnh mặt trước/sau)
CREATE TABLE IF NOT EXISTS item_photos (
    id INT AUTO_INCREMENT PRIMARY KEY,
    item_id INT NOT NULL,
    photo_url VARCHAR(500) NOT NULL,
    label VARCHAR(50) NULL, -- VD: 'front', 'back', 'main'
    FOREIGN KEY (item_id) REFERENCES items(id) ON DELETE CASCADE
);

-- 4. Bảng Claims (Hỗ trợ nhiều người cùng claim 1 item, Admin hỏi thêm chi tiết, duyệt/từ chối)
CREATE TABLE IF NOT EXISTS claims (
    id INT AUTO_INCREMENT PRIMARY KEY,
    item_id INT NOT NULL,
    claimant_id INT NOT NULL,
    proof_description TEXT NOT NULL,
    admin_question TEXT NULL, -- Admin hỏi thêm khi có nhiều người claim
    claimant_reply TEXT NULL, -- Sinh viên bổ sung mô tả
    rejection_reason TEXT NULL, -- Lý do Admin từ chối claim
    status ENUM('PENDING', 'INFO_REQUESTED', 'APPROVED', 'REJECTED') DEFAULT 'PENDING',
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    FOREIGN KEY (item_id) REFERENCES items(id) ON DELETE CASCADE,
    FOREIGN KEY (claimant_id) REFERENCES users(id) ON DELETE CASCADE
);

-- 5. Admin warning history
CREATE TABLE IF NOT EXISTS user_warnings (
    id INT AUTO_INCREMENT PRIMARY KEY,
    user_id INT NOT NULL,
    admin_id INT NOT NULL,
    reason TEXT NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_user_warnings_user_created (user_id, created_at),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (admin_id) REFERENCES users(id) ON DELETE RESTRICT
);

-- Seed the default Admin account (email: admin@univ-pau.fr / password: admin_password)
-- The hash below was produced by: node -e "require('bcrypt').hash('admin_password', 10).then(console.log)"
-- Never hand-write a bcrypt string: it will look valid and still match nothing.
INSERT IGNORE INTO users (id, email, password_hash, role, is_verified)
VALUES (1, 'admin@univ-pau.fr', '$2b$10$pYGXdv0PzGl2WplmCidaDuAQejX.oOAZUzejh3.aGPapmub1z6jR.', 'ADMIN', TRUE);