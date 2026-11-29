# SEHAT ERP — Integrated Hospital Management & Resource Planning System

A clean, HCI-compliant Hospital Management ERP web application built for government hospitals, following **Nielsen's 10 Usability Heuristics**, **Don Norman's Design Principles**, and **Universal Design** standards.

## Project Structure
- `index.html` — Main semantic HTML5 interface (Auth + OTP Verification, Dashboard, Patients & OPD, Staff Directory, Lab & Pharmacy, Inventory, Announcements, Reports, Settings)
- `css/style.css` — Responsive design system with light/high-contrast dark theme toggle
- `js/app.js` — Dynamic client-side state management, RBAC constraints, SHA-256 authentication, EmailJS OTP integration, Chart.js analytics, and CSV/JSON export
- `database/sehat_erp.sql` — MySQL relational database schema for XAMPP (`phpMyAdmin`)
- `java-backend/DatabaseManager.java` — Java JDBC backend connector for local XAMPP MySQL integration

## Quick Start (GitHub & Vercel)
1. Push this folder to a GitHub repository.
2. Import the repository into Vercel (Framework Preset: **Other** / Static HTML).
3. Open your live Vercel URL, click **Create Account**, verify your 6-digit OTP code, and add your own hospital staff, patients, lab tests, and inventory records.
