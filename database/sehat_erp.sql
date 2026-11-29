-- ============================================================================
-- SEHAT ERP: Government Hospital Management & Resource Planning System
-- Database Schema for XAMPP / MySQL (Import directly into phpMyAdmin)
-- Contains schema tables ONLY (zero pre-filled dummy records)
-- ============================================================================

CREATE DATABASE IF NOT EXISTS sehat_erp CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE sehat_erp;

-- 1. Verified System Users & Role-Based Access Control (RBAC)
CREATE TABLE IF NOT EXISTS users (
    user_id INT AUTO_INCREMENT PRIMARY KEY,
    full_name VARCHAR(120) NOT NULL,
    email VARCHAR(150) NOT NULL UNIQUE,
    password_hash VARCHAR(255) NOT NULL,
    role ENUM('Hospital Admin', 'OPD Doctor', 'Receptionist', 'Lab Technician', 'Pharmacist') NOT NULL,
    hospital_name VARCHAR(150) NOT NULL,
    otp_code VARCHAR(6) DEFAULT NULL,
    is_verified TINYINT(1) DEFAULT 0,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- 2. Hospital Staff & Doctors Directory
CREATE TABLE IF NOT EXISTS staff_directory (
    staff_id INT AUTO_INCREMENT PRIMARY KEY,
    staff_code VARCHAR(20) NOT NULL UNIQUE,
    full_name VARCHAR(120) NOT NULL,
    designation VARCHAR(60) NOT NULL,
    specialization VARCHAR(80) NOT NULL,
    hospital_name VARCHAR(150) NOT NULL,
    contact_number VARCHAR(30) NOT NULL,
    duty_status ENUM('On Duty', 'Off Duty') DEFAULT 'On Duty',
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- 3. Patient Registration & OPD/IPD Encounters
CREATE TABLE IF NOT EXISTS patients (
    patient_id INT AUTO_INCREMENT PRIMARY KEY,
    mr_number VARCHAR(25) NOT NULL UNIQUE,
    full_name VARCHAR(120) NOT NULL,
    cnic_or_phone VARCHAR(30) NOT NULL,
    age INT NOT NULL,
    gender ENUM('M', 'F') NOT NULL,
    visit_type ENUM('Outpatient', 'Inpatient') NOT NULL,
    length_of_stay_days INT DEFAULT 0,
    department VARCHAR(80) NOT NULL,
    assigned_doctor VARCHAR(120) NOT NULL,
    hospital_name VARCHAR(150) NOT NULL,
    visit_date DATE NOT NULL,
    status ENUM('Active', 'Discharged') DEFAULT 'Active',
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- 4. Laboratory Diagnostic Orders
CREATE TABLE IF NOT EXISTS lab_orders (
    lab_id INT AUTO_INCREMENT PRIMARY KEY,
    test_code VARCHAR(25) NOT NULL UNIQUE,
    patient_ref VARCHAR(150) NOT NULL,
    test_name VARCHAR(150) NOT NULL,
    status ENUM('Pending Sample', 'Result Ready') DEFAULT 'Pending Sample',
    ordered_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- 5. Pharmacy Prescriptions
CREATE TABLE IF NOT EXISTS prescriptions (
    rx_id INT AUTO_INCREMENT PRIMARY KEY,
    rx_code VARCHAR(25) NOT NULL UNIQUE,
    patient_ref VARCHAR(150) NOT NULL,
    medication_dosage VARCHAR(255) NOT NULL,
    status ENUM('Queued', 'Dispensed') DEFAULT 'Queued',
    issued_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- 6. Central Medical & Pharmacy Inventory
CREATE TABLE IF NOT EXISTS inventory (
    item_id INT AUTO_INCREMENT PRIMARY KEY,
    item_code VARCHAR(25) NOT NULL UNIQUE,
    item_name VARCHAR(150) NOT NULL,
    category ENUM('Medicine', 'Surgical Supply', 'Lab Reagent', 'Equipment') NOT NULL,
    quantity_in_stock INT NOT NULL DEFAULT 0,
    reorder_threshold INT NOT NULL DEFAULT 20,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
);

-- 7. Hospital Notice Board Announcements
CREATE TABLE IF NOT EXISTS announcements (
    notice_id INT AUTO_INCREMENT PRIMARY KEY,
    title VARCHAR(200) NOT NULL,
    body TEXT NOT NULL,
    posted_by VARCHAR(150) NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
