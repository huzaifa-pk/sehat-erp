
import com.sun.net.httpserver.Headers;
import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpServer;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Statement;
import java.sql.Timestamp;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.Executors;

/**
 * SEHAT ERP - Java HTTP REST API & JDBC Backend for XAMPP MySQL Serves REST
 * endpoints on http://localhost:8081/api/* and connects to MySQL (port 3306).
 *
 * Compile & Run from java-backend/ with mysql-connector-j-8.3.0.jar in
 * classpath: javac -cp ".;mysql-connector-j-8.3.0.jar" DatabaseManager.java
 * java -cp ".;mysql-connector-j-8.3.0.jar" DatabaseManager
 */
public class DatabaseManager {

    private static final int PORT = 8081;
    private static final String DB_URL = "jdbc:mysql://localhost:3306/sehat_erp?useSSL=false&allowPublicKeyRetrieval=true&serverTimezone=UTC";
    private static final String DB_USER = "root";
    private static final String DB_PASSWORD = ""; // Default XAMPP MySQL root password is empty
    private static final SecureRandom RANDOM = new SecureRandom();

    public static Connection getConnection() throws SQLException {
        return DriverManager.getConnection(DB_URL, DB_USER, DB_PASSWORD);
    }

    public static String sha256(String input) {
        try {
            MessageDigest md = MessageDigest.getInstance("SHA-256");
            byte[] hash = md.digest(input.getBytes(StandardCharsets.UTF_8));
            StringBuilder hex = new StringBuilder();
            for (byte b : hash) {
                hex.append(String.format("%02x", b));
            }
            return hex.toString();
        } catch (NoSuchAlgorithmException e) {
            throw new RuntimeException("SHA-256 algorithm unavailable", e);
        }
    }

    public static void main(String[] args) throws IOException {
        System.out.println("=== SEHAT ERP Java REST API Server (XAMPP MySQL) ===");
        try (Connection conn = getConnection()) {
            if (conn != null) {
                System.out.println("Connected successfully to XAMPP MySQL database: sehat_erp");
            }
        } catch (SQLException e) {
            System.err.println("WARNING: MySQL connection failed at startup: " + e.getMessage());
            System.err.println("Ensure XAMPP MySQL is running on port 3306 and database/sehat_erp.sql is imported.");
        }

        HttpServer server = HttpServer.create(new InetSocketAddress(PORT), 0);
        server.createContext("/api/", DatabaseManager::handleApiRequest);
        server.setExecutor(Executors.newFixedThreadPool(10));
        server.start();
        System.out.println("SEHAT ERP API listening on http://localhost:" + PORT + "/api/");
    }

    /* ================= HTTP ROUTER & CORS ================= */
    private static void handleApiRequest(HttpExchange exchange) throws IOException {
        addCorsHeaders(exchange.getResponseHeaders());
        String method = exchange.getRequestMethod().toUpperCase();

        if ("OPTIONS".equals(method)) {
            exchange.sendResponseHeaders(204, -1);
            exchange.close();
            return;
        }

        String path = exchange.getRequestURI().getPath();
        if (path.endsWith("/") && path.length() > 1) {
            path = path.substring(0, path.length() - 1);
        }

        try {
            if ("/api/health".equals(path) && "GET".equals(method)) {
                handleHealth(exchange);
                return;
            }
            if ("/api/register".equals(path) && "POST".equals(method)) {
                handleRegister(exchange);
                return;
            }
            if ("/api/verify-otp".equals(path) && "POST".equals(method)) {
                handleVerifyOtp(exchange);
                return;
            }
            if ("/api/login".equals(path) && "POST".equals(method)) {
                handleLogin(exchange);
                return;
            }

            // Resource routes: /api/{resource} or /api/{resource}/{id}
            String sub = path.length() > 5 ? path.substring(5) : ""; // after "/api/"
            String[] parts = sub.split("/");
            if (parts.length == 0 || parts[0].isEmpty() || parts.length > 2) {
                sendError(exchange, 404, "Endpoint not found: " + path);
                return;
            }

            String resource = parts[0];
            Integer id = null;
            if (parts.length == 2) {
                try {
                    id = Integer.parseInt(parts[1]);
                } catch (NumberFormatException e) {
                    sendError(exchange, 400, "Invalid numeric ID: " + parts[1]);
                    return;
                }
            }

            switch (resource) {
                case "users":
                    handleUsersCrud(exchange, method, id);
                    break;
                case "staff_directory":
                    handleStaffCrud(exchange, method, id);
                    break;
                case "patients":
                    handlePatientsCrud(exchange, method, id);
                    break;
                case "lab_orders":
                    handleLabCrud(exchange, method, id);
                    break;
                case "prescriptions":
                    handlePrescriptionsCrud(exchange, method, id);
                    break;
                case "inventory":
                    handleInventoryCrud(exchange, method, id);
                    break;
                case "announcements":
                    handleAnnouncementsCrud(exchange, method, id);
                    break;
                default:
                    sendError(exchange, 404, "Unknown resource: " + resource);
            }
        } catch (SQLException e) {
            e.printStackTrace();
            sendError(exchange, 500, "Database error: " + e.getMessage());
        } catch (IllegalArgumentException e) {
            sendError(exchange, 400, e.getMessage());
        } catch (Exception e) {
            e.printStackTrace();
            sendError(exchange, 500, "Internal server error: " + e.getMessage());
        }
    }

    private static void addCorsHeaders(Headers headers) {
        headers.set("Access-Control-Allow-Origin", "*");
        headers.set("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, OPTIONS");
        headers.set("Access-Control-Allow-Headers", "Content-Type, Authorization");
        headers.set("Content-Type", "application/json; charset=UTF-8");
    }

    /* ================= AUTHENTICATION ENDPOINTS ================= */
    private static void handleHealth(HttpExchange exchange) throws IOException {
        try (Connection conn = getConnection()) {
            Map<String, Object> res = new LinkedHashMap<>();
            res.put("status", "ok");
            res.put("database", conn != null && !conn.isClosed() ? "connected" : "disconnected");
            sendJson(exchange, 200, res);
        } catch (SQLException e) {
            Map<String, Object> res = new LinkedHashMap<>();
            res.put("status", "error");
            res.put("database", "disconnected");
            res.put("error", e.getMessage());
            sendJson(exchange, 503, res);
        }
    }

    private static void handleRegister(HttpExchange exchange) throws IOException, SQLException {
        Map<String, Object> body = readJsonBody(exchange);
        String name = reqStr(body, "name", "full_name");
        String email = reqStr(body, "email").toLowerCase();
        String role = reqStr(body, "role");
        String hospital = reqStr(body, "hospital", "hospital_name");
        String rawPassword = optStr(body, null, "password");
        String passwordHash = optStr(body, null, "passwordHash", "password_hash");
        if (passwordHash == null || passwordHash.isEmpty()) {
            if (rawPassword == null || rawPassword.isEmpty()) {
                throw new IllegalArgumentException("Password is required.");
            }
            passwordHash = sha256(rawPassword);
        }

        String otp = String.format("%06d", RANDOM.nextInt(1000000));

        try (Connection conn = getConnection()) {
            String checkSql = "SELECT user_id, is_verified FROM users WHERE email = ?";
            try (PreparedStatement checkStmt = conn.prepareStatement(checkSql)) {
                checkStmt.setString(1, email);
                ResultSet rs = checkStmt.executeQuery();
                if (rs.next()) {
                    int existingId = rs.getInt("user_id");
                    boolean verified = rs.getInt("is_verified") == 1;
                    if (verified) {
                        sendError(exchange, 409, "An active verified account already exists for this email. Please Sign In.");
                        return;
                    }
                    String updateSql = "UPDATE users SET full_name = ?, password_hash = ?, role = ?, hospital_name = ?, otp_code = ?, is_verified = 0 WHERE user_id = ?";
                    try (PreparedStatement up = conn.prepareStatement(updateSql)) {
                        up.setString(1, name);
                        up.setString(2, passwordHash);
                        up.setString(3, role);
                        up.setString(4, hospital);
                        up.setString(5, otp);
                        up.setInt(6, existingId);
                        up.executeUpdate();
                    }
                    Map<String, Object> res = new LinkedHashMap<>();
                    res.put("message", "OTP regenerated for pending account.");
                    res.put("otpCode", otp);
                    res.put("user", userMap(existingId, name, email, role, hospital, false, null));
                    sendJson(exchange, 200, res);
                    return;
                }
            }

            String insertSql = "INSERT INTO users (full_name, email, password_hash, role, hospital_name, otp_code, is_verified) VALUES (?, ?, ?, ?, ?, ?, 0)";
            try (PreparedStatement stmt = conn.prepareStatement(insertSql, Statement.RETURN_GENERATED_KEYS)) {
                stmt.setString(1, name);
                stmt.setString(2, email);
                stmt.setString(3, passwordHash);
                stmt.setString(4, role);
                stmt.setString(5, hospital);
                stmt.setString(6, otp);
                stmt.executeUpdate();
                int newId = getGeneratedId(stmt);

                Map<String, Object> res = new LinkedHashMap<>();
                res.put("message", "Registration created. Verify 6-digit OTP.");
                res.put("otpCode", otp);
                res.put("user", userMap(newId, name, email, role, hospital, false, null));
                sendJson(exchange, 201, res);
            }
        }
    }

    private static void handleVerifyOtp(HttpExchange exchange) throws IOException, SQLException {
        Map<String, Object> body = readJsonBody(exchange);
        String email = reqStr(body, "email").toLowerCase();
        String enteredOtp = reqStr(body, "otp", "otpCode", "otp_code");

        String selectSql = "SELECT user_id, full_name, email, role, hospital_name, otp_code, created_at FROM users WHERE email = ? AND is_verified = 0";
        String updateSql = "UPDATE users SET is_verified = 1, otp_code = NULL WHERE user_id = ?";

        try (Connection conn = getConnection(); PreparedStatement selectStmt = conn.prepareStatement(selectSql)) {
            selectStmt.setString(1, email);
            ResultSet rs = selectStmt.executeQuery();
            if (!rs.next()) {
                sendError(exchange, 400, "No pending verification found for this email.");
                return;
            }
            String storedOtp = rs.getString("otp_code");
            if (storedOtp == null || !storedOtp.equals(enteredOtp)) {
                sendError(exchange, 400, "Invalid 6-digit code. Please check the code and try again.");
                return;
            }
            int userId = rs.getInt("user_id");
            try (PreparedStatement updateStmt = conn.prepareStatement(updateSql)) {
                updateStmt.setInt(1, userId);
                updateStmt.executeUpdate();
            }

            Map<String, Object> res = new LinkedHashMap<>();
            res.put("verified", true);
            res.put("user", userMap(
                    userId,
                    rs.getString("full_name"),
                    rs.getString("email"),
                    rs.getString("role"),
                    rs.getString("hospital_name"),
                    true,
                    rs.getTimestamp("created_at")
            ));
            sendJson(exchange, 200, res);
        }
    }

    private static void handleLogin(HttpExchange exchange) throws IOException, SQLException {
        Map<String, Object> body = readJsonBody(exchange);
        String email = reqStr(body, "email").toLowerCase();
        String rawPassword = optStr(body, null, "password");
        String passwordHash = optStr(body, null, "passwordHash", "password_hash");
        if (passwordHash == null || passwordHash.isEmpty()) {
            if (rawPassword == null || rawPassword.isEmpty()) {
                throw new IllegalArgumentException("Password is required.");
            }
            passwordHash = sha256(rawPassword);
        }

        String sql = "SELECT user_id, full_name, email, password_hash, role, hospital_name, is_verified, created_at FROM users WHERE email = ?";
        try (Connection conn = getConnection(); PreparedStatement stmt = conn.prepareStatement(sql)) {
            stmt.setString(1, email);
            ResultSet rs = stmt.executeQuery();
            if (!rs.next() || !passwordHash.equals(rs.getString("password_hash"))) {
                sendError(exchange, 401, "Incorrect email or password. If you have not created an account yet, click \"Create Account\".");
                return;
            }
            if (rs.getInt("is_verified") != 1) {
                sendError(exchange, 403, "Your account is pending OTP verification. Please register again to verify.");
                return;
            }
            Map<String, Object> res = new LinkedHashMap<>();
            res.put("user", userMap(
                    rs.getInt("user_id"),
                    rs.getString("full_name"),
                    rs.getString("email"),
                    rs.getString("role"),
                    rs.getString("hospital_name"),
                    true,
                    rs.getTimestamp("created_at")
            ));
            sendJson(exchange, 200, res);
        }
    }

    /* ================= TABLE 1: USERS CRUD ================= */
    private static void handleUsersCrud(HttpExchange exchange, String method, Integer id) throws IOException, SQLException {
        try (Connection conn = getConnection()) {
            switch (method) {
                case "GET": {
                    if (id == null) {
                        String sql = "SELECT user_id, full_name, email, role, hospital_name, is_verified, created_at FROM users ORDER BY user_id DESC";
                        try (PreparedStatement stmt = conn.prepareStatement(sql); ResultSet rs = stmt.executeQuery()) {
                            List<Map<String, Object>> list = new ArrayList<>();
                            while (rs.next()) {
                                list.add(readUserRow(rs));
                            }
                            sendJson(exchange, 200, list);
                        }
                    } else {
                        String sql = "SELECT user_id, full_name, email, role, hospital_name, is_verified, created_at FROM users WHERE user_id = ?";
                        try (PreparedStatement stmt = conn.prepareStatement(sql)) {
                            stmt.setInt(1, id);
                            ResultSet rs = stmt.executeQuery();
                            if (!rs.next()) {
                                sendError(exchange, 404, "User not found.");
                                return;
                            }
                            sendJson(exchange, 200, readUserRow(rs));
                        }
                    }
                    break;
                }
                case "POST": {
                    Map<String, Object> body = readJsonBody(exchange);
                    String name = reqStr(body, "name", "full_name");
                    String email = reqStr(body, "email").toLowerCase();
                    String role = reqStr(body, "role");
                    String hospital = reqStr(body, "hospital", "hospital_name");
                    String rawPwd = optStr(body, null, "password");
                    String pwdHash = optStr(body, null, "passwordHash", "password_hash");
                    if (pwdHash == null || pwdHash.isEmpty()) {
                        if (rawPwd == null || rawPwd.isEmpty()) {
                            throw new IllegalArgumentException("Password is required.");
                        }
                        pwdHash = sha256(rawPwd);
                    }
                    boolean verified = optBool(body, true, "verified", "is_verified");

                    String sql = "INSERT INTO users (full_name, email, password_hash, role, hospital_name, otp_code, is_verified) VALUES (?, ?, ?, ?, ?, NULL, ?)";
                    try (PreparedStatement stmt = conn.prepareStatement(sql, Statement.RETURN_GENERATED_KEYS)) {
                        stmt.setString(1, name);
                        stmt.setString(2, email);
                        stmt.setString(3, pwdHash);
                        stmt.setString(4, role);
                        stmt.setString(5, hospital);
                        stmt.setInt(6, verified ? 1 : 0);
                        stmt.executeUpdate();
                        int newId = getGeneratedId(stmt);
                        sendJson(exchange, 201, userMap(newId, name, email, role, hospital, verified, null));
                    }
                    break;
                }
                case "PUT": {
                    if (id == null) {
                        sendError(exchange, 400, "User ID is required in URL.");
                        return;
                    }
                    Map<String, Object> body = readJsonBody(exchange);
                    String selectSql = "SELECT user_id, full_name, email, password_hash, role, hospital_name, is_verified FROM users WHERE user_id = ?";
                    String name, email, pwdHash, role, hospital;
                    boolean verified;
                    try (PreparedStatement sel = conn.prepareStatement(selectSql)) {
                        sel.setInt(1, id);
                        ResultSet rs = sel.executeQuery();
                        if (!rs.next()) {
                            sendError(exchange, 404, "User not found.");
                            return;
                        }
                        name = optStr(body, rs.getString("full_name"), "name", "full_name");
                        email = optStr(body, rs.getString("email"), "email").toLowerCase();
                        role = optStr(body, rs.getString("role"), "role");
                        hospital = optStr(body, rs.getString("hospital_name"), "hospital", "hospital_name");
                        verified = optBool(body, rs.getInt("is_verified") == 1, "verified", "is_verified");
                        String newRawPwd = optStr(body, null, "password");
                        pwdHash = (newRawPwd != null && !newRawPwd.isEmpty())
                                ? sha256(newRawPwd)
                                : optStr(body, rs.getString("password_hash"), "passwordHash", "password_hash");
                    }
                    String updSql = "UPDATE users SET full_name = ?, email = ?, password_hash = ?, role = ?, hospital_name = ?, is_verified = ? WHERE user_id = ?";
                    try (PreparedStatement upd = conn.prepareStatement(updSql)) {
                        upd.setString(1, name);
                        upd.setString(2, email);
                        upd.setString(3, pwdHash);
                        upd.setString(4, role);
                        upd.setString(5, hospital);
                        upd.setInt(6, verified ? 1 : 0);
                        upd.setInt(7, id);
                        upd.executeUpdate();
                    }
                    sendJson(exchange, 200, userMap(id, name, email, role, hospital, verified, null));
                    break;
                }
                case "DELETE": {
                    if (id == null) {
                        sendError(exchange, 400, "User ID is required in URL.");
                        return;
                    }
                    deleteById(exchange, conn, "DELETE FROM users WHERE user_id = ?", id, "User");
                    break;
                }
                default:
                    sendError(exchange, 405, "Method not allowed: " + method);
            }
        }
    }

    /* ================= TABLE 2: STAFF_DIRECTORY CRUD ================= */
    private static void handleStaffCrud(HttpExchange exchange, String method, Integer id) throws IOException, SQLException {
        try (Connection conn = getConnection()) {
            switch (method) {
                case "GET": {
                    if (id == null) {
                        String sql = "SELECT * FROM staff_directory ORDER BY staff_id DESC";
                        try (PreparedStatement stmt = conn.prepareStatement(sql); ResultSet rs = stmt.executeQuery()) {
                            List<Map<String, Object>> list = new ArrayList<>();
                            while (rs.next()) {
                                list.add(readStaffRow(rs));
                            }
                            sendJson(exchange, 200, list);
                        }
                    } else {
                        String sql = "SELECT * FROM staff_directory WHERE staff_id = ?";
                        try (PreparedStatement stmt = conn.prepareStatement(sql)) {
                            stmt.setInt(1, id);
                            ResultSet rs = stmt.executeQuery();
                            if (!rs.next()) {
                                sendError(exchange, 404, "Staff member not found.");
                                return;
                            }
                            sendJson(exchange, 200, readStaffRow(rs));
                        }
                    }
                    break;
                }
                case "POST": {
                    Map<String, Object> body = readJsonBody(exchange);
                    String staffCode = optStr(body, null, "staffId", "staff_code");
                    if (staffCode == null || staffCode.isEmpty() || codeExists(conn, "staff_directory", "staff_code", staffCode)) {
                        staffCode = generateUniqueCode(conn, "staff_directory", "staff_code", "staff_id", "STF-", 101);
                    }
                    String name = reqStr(body, "name", "full_name");
                    String role = reqStr(body, "role", "designation");
                    String spec = reqStr(body, "specialization");
                    String hospital = reqStr(body, "hospital", "hospital_name");
                    String phone = reqStr(body, "phone", "contact_number");
                    String dutyStatus = resolveDutyStatus(body, "On Duty");

                    String sql = "INSERT INTO staff_directory (staff_code, full_name, designation, specialization, hospital_name, contact_number, duty_status) VALUES (?, ?, ?, ?, ?, ?, ?)";
                    try (PreparedStatement stmt = conn.prepareStatement(sql, Statement.RETURN_GENERATED_KEYS)) {
                        stmt.setString(1, staffCode);
                        stmt.setString(2, name);
                        stmt.setString(3, role);
                        stmt.setString(4, spec);
                        stmt.setString(5, hospital);
                        stmt.setString(6, phone);
                        stmt.setString(7, dutyStatus);
                        stmt.executeUpdate();
                        int newId = getGeneratedId(stmt);
                        sendJson(exchange, 201, fetchSingle(conn, "SELECT * FROM staff_directory WHERE staff_id = ?", newId, DatabaseManager::readStaffRow));
                    }
                    break;
                }
                case "PUT": {
                    if (id == null) {
                        sendError(exchange, 400, "Staff ID is required in URL.");
                        return;
                    }
                    Map<String, Object> body = readJsonBody(exchange);
                    String staffCode, name, role, spec, hospital, phone, dutyStatus;
                    try (PreparedStatement sel = conn.prepareStatement("SELECT * FROM staff_directory WHERE staff_id = ?")) {
                        sel.setInt(1, id);
                        ResultSet rs = sel.executeQuery();
                        if (!rs.next()) {
                            sendError(exchange, 404, "Staff member not found.");
                            return;
                        }
                        staffCode = optStr(body, rs.getString("staff_code"), "staffId", "staff_code");
                        name = optStr(body, rs.getString("full_name"), "name", "full_name");
                        role = optStr(body, rs.getString("designation"), "role", "designation");
                        spec = optStr(body, rs.getString("specialization"), "specialization");
                        hospital = optStr(body, rs.getString("hospital_name"), "hospital", "hospital_name");
                        phone = optStr(body, rs.getString("contact_number"), "phone", "contact_number");
                        dutyStatus = resolveDutyStatus(body, rs.getString("duty_status"));
                    }
                    String updSql = "UPDATE staff_directory SET staff_code = ?, full_name = ?, designation = ?, specialization = ?, hospital_name = ?, contact_number = ?, duty_status = ? WHERE staff_id = ?";
                    try (PreparedStatement upd = conn.prepareStatement(updSql)) {
                        upd.setString(1, staffCode);
                        upd.setString(2, name);
                        upd.setString(3, role);
                        upd.setString(4, spec);
                        upd.setString(5, hospital);
                        upd.setString(6, phone);
                        upd.setString(7, dutyStatus);
                        upd.setInt(8, id);
                        upd.executeUpdate();
                    }
                    sendJson(exchange, 200, fetchSingle(conn, "SELECT * FROM staff_directory WHERE staff_id = ?", id, DatabaseManager::readStaffRow));
                    break;
                }
                case "DELETE": {
                    if (id == null) {
                        sendError(exchange, 400, "Staff ID is required in URL.");
                        return;
                    }
                    deleteById(exchange, conn, "DELETE FROM staff_directory WHERE staff_id = ?", id, "Staff member");
                    break;
                }
                default:
                    sendError(exchange, 405, "Method not allowed: " + method);
            }
        }
    }

    /* ================= TABLE 3: PATIENTS CRUD ================= */
    private static void handlePatientsCrud(HttpExchange exchange, String method, Integer id) throws IOException, SQLException {
        try (Connection conn = getConnection()) {
            switch (method) {
                case "GET": {
                    if (id == null) {
                        String sql = "SELECT * FROM patients ORDER BY patient_id DESC";
                        try (PreparedStatement stmt = conn.prepareStatement(sql); ResultSet rs = stmt.executeQuery()) {
                            List<Map<String, Object>> list = new ArrayList<>();
                            while (rs.next()) {
                                list.add(readPatientRow(rs));
                            }
                            sendJson(exchange, 200, list);
                        }
                    } else {
                        String sql = "SELECT * FROM patients WHERE patient_id = ?";
                        try (PreparedStatement stmt = conn.prepareStatement(sql)) {
                            stmt.setInt(1, id);
                            ResultSet rs = stmt.executeQuery();
                            if (!rs.next()) {
                                sendError(exchange, 404, "Patient not found.");
                                return;
                            }
                            sendJson(exchange, 200, readPatientRow(rs));
                        }
                    }
                    break;
                }
                case "POST": {
                    Map<String, Object> body = readJsonBody(exchange);
                    String mrNumber = optStr(body, null, "mrNumber", "mr_number");
                    if (mrNumber == null || mrNumber.isEmpty() || codeExists(conn, "patients", "mr_number", mrNumber)) {
                        mrNumber = generateUniqueCode(conn, "patients", "mr_number", "patient_id", "MR-", 1001);
                    }
                    String name = reqStr(body, "name", "full_name");
                    String cnic = reqStr(body, "cnic", "cnic_or_phone");
                    int age = reqInt(body, "age");
                    String gender = reqStr(body, "gender");
                    String visitType = reqStr(body, "visitType", "visit_type");
                    int stayDays = optInt(body, 0, "stayDays", "length_of_stay_days");
                    String dept = reqStr(body, "department");
                    String doctor = reqStr(body, "doctor", "assigned_doctor");
                    String hospital = reqStr(body, "hospital", "hospital_name");
                    String visitDate = optStr(body, LocalDate.now().toString(), "date", "visit_date");
                    String status = optStr(body, "Active", "status");

                    String sql = "INSERT INTO patients (mr_number, full_name, cnic_or_phone, age, gender, visit_type, length_of_stay_days, department, assigned_doctor, hospital_name, visit_date, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)";
                    try (PreparedStatement stmt = conn.prepareStatement(sql, Statement.RETURN_GENERATED_KEYS)) {
                        stmt.setString(1, mrNumber);
                        stmt.setString(2, name);
                        stmt.setString(3, cnic);
                        stmt.setInt(4, age);
                        stmt.setString(5, gender);
                        stmt.setString(6, visitType);
                        stmt.setInt(7, stayDays);
                        stmt.setString(8, dept);
                        stmt.setString(9, doctor);
                        stmt.setString(10, hospital);
                        stmt.setString(11, visitDate);
                        stmt.setString(12, status);
                        stmt.executeUpdate();
                        int newId = getGeneratedId(stmt);
                        sendJson(exchange, 201, fetchSingle(conn, "SELECT * FROM patients WHERE patient_id = ?", newId, DatabaseManager::readPatientRow));
                    }
                    break;
                }
                case "PUT": {
                    if (id == null) {
                        sendError(exchange, 400, "Patient ID is required in URL.");
                        return;
                    }
                    Map<String, Object> body = readJsonBody(exchange);
                    String mrNumber, name, cnic, gender, visitType, dept, doctor, hospital, visitDate, status;
                    int age, stayDays;
                    try (PreparedStatement sel = conn.prepareStatement("SELECT * FROM patients WHERE patient_id = ?")) {
                        sel.setInt(1, id);
                        ResultSet rs = sel.executeQuery();
                        if (!rs.next()) {
                            sendError(exchange, 404, "Patient not found.");
                            return;
                        }
                        mrNumber = optStr(body, rs.getString("mr_number"), "mrNumber", "mr_number");
                        name = optStr(body, rs.getString("full_name"), "name", "full_name");
                        cnic = optStr(body, rs.getString("cnic_or_phone"), "cnic", "cnic_or_phone");
                        age = optInt(body, rs.getInt("age"), "age");
                        gender = optStr(body, rs.getString("gender"), "gender");
                        visitType = optStr(body, rs.getString("visit_type"), "visitType", "visit_type");
                        stayDays = optInt(body, rs.getInt("length_of_stay_days"), "stayDays", "length_of_stay_days");
                        dept = optStr(body, rs.getString("department"), "department");
                        doctor = optStr(body, rs.getString("assigned_doctor"), "doctor", "assigned_doctor");
                        hospital = optStr(body, rs.getString("hospital_name"), "hospital", "hospital_name");
                        visitDate = optStr(body, rs.getString("visit_date"), "date", "visit_date");
                        status = optStr(body, rs.getString("status"), "status");
                    }
                    String updSql = "UPDATE patients SET mr_number = ?, full_name = ?, cnic_or_phone = ?, age = ?, gender = ?, visit_type = ?, length_of_stay_days = ?, department = ?, assigned_doctor = ?, hospital_name = ?, visit_date = ?, status = ? WHERE patient_id = ?";
                    try (PreparedStatement upd = conn.prepareStatement(updSql)) {
                        upd.setString(1, mrNumber);
                        upd.setString(2, name);
                        upd.setString(3, cnic);
                        upd.setInt(4, age);
                        upd.setString(5, gender);
                        upd.setString(6, visitType);
                        upd.setInt(7, stayDays);
                        upd.setString(8, dept);
                        upd.setString(9, doctor);
                        upd.setString(10, hospital);
                        upd.setString(11, visitDate);
                        upd.setString(12, status);
                        upd.setInt(13, id);
                        upd.executeUpdate();
                    }
                    sendJson(exchange, 200, fetchSingle(conn, "SELECT * FROM patients WHERE patient_id = ?", id, DatabaseManager::readPatientRow));
                    break;
                }
                case "DELETE": {
                    if (id == null) {
                        sendError(exchange, 400, "Patient ID is required in URL.");
                        return;
                    }
                    deleteById(exchange, conn, "DELETE FROM patients WHERE patient_id = ?", id, "Patient");
                    break;
                }
                default:
                    sendError(exchange, 405, "Method not allowed: " + method);
            }
        }
    }

    /* ================= TABLE 4: LAB_ORDERS CRUD ================= */
    private static void handleLabCrud(HttpExchange exchange, String method, Integer id) throws IOException, SQLException {
        try (Connection conn = getConnection()) {
            switch (method) {
                case "GET": {
                    if (id == null) {
                        String sql = "SELECT * FROM lab_orders ORDER BY lab_id DESC";
                        try (PreparedStatement stmt = conn.prepareStatement(sql); ResultSet rs = stmt.executeQuery()) {
                            List<Map<String, Object>> list = new ArrayList<>();
                            while (rs.next()) {
                                list.add(readLabRow(rs));
                            }
                            sendJson(exchange, 200, list);
                        }
                    } else {
                        String sql = "SELECT * FROM lab_orders WHERE lab_id = ?";
                        try (PreparedStatement stmt = conn.prepareStatement(sql)) {
                            stmt.setInt(1, id);
                            ResultSet rs = stmt.executeQuery();
                            if (!rs.next()) {
                                sendError(exchange, 404, "Lab order not found.");
                                return;
                            }
                            sendJson(exchange, 200, readLabRow(rs));
                        }
                    }
                    break;
                }
                case "POST": {
                    Map<String, Object> body = readJsonBody(exchange);
                    String testCode = optStr(body, null, "testId", "test_code");
                    if (testCode == null || testCode.isEmpty() || codeExists(conn, "lab_orders", "test_code", testCode)) {
                        testCode = generateUniqueCode(conn, "lab_orders", "test_code", "lab_id", "LAB-", 501);
                    }
                    String patientRef = reqStr(body, "patient", "patient_ref");
                    String testName = reqStr(body, "testName", "test_name");
                    String status = optStr(body, "Pending Sample", "status");

                    String sql = "INSERT INTO lab_orders (test_code, patient_ref, test_name, status) VALUES (?, ?, ?, ?)";
                    try (PreparedStatement stmt = conn.prepareStatement(sql, Statement.RETURN_GENERATED_KEYS)) {
                        stmt.setString(1, testCode);
                        stmt.setString(2, patientRef);
                        stmt.setString(3, testName);
                        stmt.setString(4, status);
                        stmt.executeUpdate();
                        int newId = getGeneratedId(stmt);
                        sendJson(exchange, 201, fetchSingle(conn, "SELECT * FROM lab_orders WHERE lab_id = ?", newId, DatabaseManager::readLabRow));
                    }
                    break;
                }
                case "PUT": {
                    if (id == null) {
                        sendError(exchange, 400, "Lab ID is required in URL.");
                        return;
                    }
                    Map<String, Object> body = readJsonBody(exchange);
                    String testCode, patientRef, testName, status;
                    try (PreparedStatement sel = conn.prepareStatement("SELECT * FROM lab_orders WHERE lab_id = ?")) {
                        sel.setInt(1, id);
                        ResultSet rs = sel.executeQuery();
                        if (!rs.next()) {
                            sendError(exchange, 404, "Lab order not found.");
                            return;
                        }
                        testCode = optStr(body, rs.getString("test_code"), "testId", "test_code");
                        patientRef = optStr(body, rs.getString("patient_ref"), "patient", "patient_ref");
                        testName = optStr(body, rs.getString("test_name"), "testName", "test_name");
                        status = optStr(body, rs.getString("status"), "status");
                    }
                    String updSql = "UPDATE lab_orders SET test_code = ?, patient_ref = ?, test_name = ?, status = ? WHERE lab_id = ?";
                    try (PreparedStatement upd = conn.prepareStatement(updSql)) {
                        upd.setString(1, testCode);
                        upd.setString(2, patientRef);
                        upd.setString(3, testName);
                        upd.setString(4, status);
                        upd.setInt(5, id);
                        upd.executeUpdate();
                    }
                    sendJson(exchange, 200, fetchSingle(conn, "SELECT * FROM lab_orders WHERE lab_id = ?", id, DatabaseManager::readLabRow));
                    break;
                }
                case "DELETE": {
                    if (id == null) {
                        sendError(exchange, 400, "Lab ID is required in URL.");
                        return;
                    }
                    deleteById(exchange, conn, "DELETE FROM lab_orders WHERE lab_id = ?", id, "Lab order");
                    break;
                }
                default:
                    sendError(exchange, 405, "Method not allowed: " + method);
            }
        }
    }

    /* ================= TABLE 5: PRESCRIPTIONS CRUD ================= */
    private static void handlePrescriptionsCrud(HttpExchange exchange, String method, Integer id) throws IOException, SQLException {
        try (Connection conn = getConnection()) {
            switch (method) {
                case "GET": {
                    if (id == null) {
                        String sql = "SELECT * FROM prescriptions ORDER BY rx_id DESC";
                        try (PreparedStatement stmt = conn.prepareStatement(sql); ResultSet rs = stmt.executeQuery()) {
                            List<Map<String, Object>> list = new ArrayList<>();
                            while (rs.next()) {
                                list.add(readPrescriptionRow(rs));
                            }
                            sendJson(exchange, 200, list);
                        }
                    } else {
                        String sql = "SELECT * FROM prescriptions WHERE rx_id = ?";
                        try (PreparedStatement stmt = conn.prepareStatement(sql)) {
                            stmt.setInt(1, id);
                            ResultSet rs = stmt.executeQuery();
                            if (!rs.next()) {
                                sendError(exchange, 404, "Prescription not found.");
                                return;
                            }
                            sendJson(exchange, 200, readPrescriptionRow(rs));
                        }
                    }
                    break;
                }
                case "POST": {
                    Map<String, Object> body = readJsonBody(exchange);
                    String rxCode = optStr(body, null, "rxId", "rx_code");
                    if (rxCode == null || rxCode.isEmpty() || codeExists(conn, "prescriptions", "rx_code", rxCode)) {
                        rxCode = generateUniqueCode(conn, "prescriptions", "rx_code", "rx_id", "RX-", 301);
                    }
                    String patientRef = reqStr(body, "patient", "patient_ref");
                    String medication = reqStr(body, "medication", "medication_dosage");
                    String status = optStr(body, "Queued", "status");

                    String sql = "INSERT INTO prescriptions (rx_code, patient_ref, medication_dosage, status) VALUES (?, ?, ?, ?)";
                    try (PreparedStatement stmt = conn.prepareStatement(sql, Statement.RETURN_GENERATED_KEYS)) {
                        stmt.setString(1, rxCode);
                        stmt.setString(2, patientRef);
                        stmt.setString(3, medication);
                        stmt.setString(4, status);
                        stmt.executeUpdate();
                        int newId = getGeneratedId(stmt);
                        sendJson(exchange, 201, fetchSingle(conn, "SELECT * FROM prescriptions WHERE rx_id = ?", newId, DatabaseManager::readPrescriptionRow));
                    }
                    break;
                }
                case "PUT": {
                    if (id == null) {
                        sendError(exchange, 400, "Prescription ID is required in URL.");
                        return;
                    }
                    Map<String, Object> body = readJsonBody(exchange);
                    String rxCode, patientRef, medication, status;
                    try (PreparedStatement sel = conn.prepareStatement("SELECT * FROM prescriptions WHERE rx_id = ?")) {
                        sel.setInt(1, id);
                        ResultSet rs = sel.executeQuery();
                        if (!rs.next()) {
                            sendError(exchange, 404, "Prescription not found.");
                            return;
                        }
                        rxCode = optStr(body, rs.getString("rx_code"), "rxId", "rx_code");
                        patientRef = optStr(body, rs.getString("patient_ref"), "patient", "patient_ref");
                        medication = optStr(body, rs.getString("medication_dosage"), "medication", "medication_dosage");
                        status = optStr(body, rs.getString("status"), "status");
                    }
                    String updSql = "UPDATE prescriptions SET rx_code = ?, patient_ref = ?, medication_dosage = ?, status = ? WHERE rx_id = ?";
                    try (PreparedStatement upd = conn.prepareStatement(updSql)) {
                        upd.setString(1, rxCode);
                        upd.setString(2, patientRef);
                        upd.setString(3, medication);
                        upd.setString(4, status);
                        upd.setInt(5, id);
                        upd.executeUpdate();
                    }
                    sendJson(exchange, 200, fetchSingle(conn, "SELECT * FROM prescriptions WHERE rx_id = ?", id, DatabaseManager::readPrescriptionRow));
                    break;
                }
                case "DELETE": {
                    if (id == null) {
                        sendError(exchange, 400, "Prescription ID is required in URL.");
                        return;
                    }
                    deleteById(exchange, conn, "DELETE FROM prescriptions WHERE rx_id = ?", id, "Prescription");
                    break;
                }
                default:
                    sendError(exchange, 405, "Method not allowed: " + method);
            }
        }
    }

    /* ================= TABLE 6: INVENTORY CRUD ================= */
    private static void handleInventoryCrud(HttpExchange exchange, String method, Integer id) throws IOException, SQLException {
        try (Connection conn = getConnection()) {
            switch (method) {
                case "GET": {
                    if (id == null) {
                        String sql = "SELECT * FROM inventory ORDER BY item_id DESC";
                        try (PreparedStatement stmt = conn.prepareStatement(sql); ResultSet rs = stmt.executeQuery()) {
                            List<Map<String, Object>> list = new ArrayList<>();
                            while (rs.next()) {
                                list.add(readInventoryRow(rs));
                            }
                            sendJson(exchange, 200, list);
                        }
                    } else {
                        String sql = "SELECT * FROM inventory WHERE item_id = ?";
                        try (PreparedStatement stmt = conn.prepareStatement(sql)) {
                            stmt.setInt(1, id);
                            ResultSet rs = stmt.executeQuery();
                            if (!rs.next()) {
                                sendError(exchange, 404, "Inventory item not found.");
                                return;
                            }
                            sendJson(exchange, 200, readInventoryRow(rs));
                        }
                    }
                    break;
                }
                case "POST": {
                    Map<String, Object> body = readJsonBody(exchange);
                    String itemCode = optStr(body, null, "code", "item_code");
                    if (itemCode == null || itemCode.isEmpty() || codeExists(conn, "inventory", "item_code", itemCode)) {
                        itemCode = generateUniqueCode(conn, "inventory", "item_code", "item_id", "INV-", 201);
                    }
                    String name = reqStr(body, "name", "item_name");
                    String category = reqStr(body, "category");
                    int qty = reqInt(body, "qty", "quantity_in_stock");
                    int reorder = optInt(body, 20, "reorderLevel", "reorder_threshold");

                    String sql = "INSERT INTO inventory (item_code, item_name, category, quantity_in_stock, reorder_threshold) VALUES (?, ?, ?, ?, ?)";
                    try (PreparedStatement stmt = conn.prepareStatement(sql, Statement.RETURN_GENERATED_KEYS)) {
                        stmt.setString(1, itemCode);
                        stmt.setString(2, name);
                        stmt.setString(3, category);
                        stmt.setInt(4, Math.max(0, qty));
                        stmt.setInt(5, Math.max(1, reorder));
                        stmt.executeUpdate();
                        int newId = getGeneratedId(stmt);
                        sendJson(exchange, 201, fetchSingle(conn, "SELECT * FROM inventory WHERE item_id = ?", newId, DatabaseManager::readInventoryRow));
                    }
                    break;
                }
                case "PUT": {
                    if (id == null) {
                        sendError(exchange, 400, "Inventory item ID is required in URL.");
                        return;
                    }
                    Map<String, Object> body = readJsonBody(exchange);
                    String itemCode, name, category;
                    int qty, reorder;
                    try (PreparedStatement sel = conn.prepareStatement("SELECT * FROM inventory WHERE item_id = ?")) {
                        sel.setInt(1, id);
                        ResultSet rs = sel.executeQuery();
                        if (!rs.next()) {
                            sendError(exchange, 404, "Inventory item not found.");
                            return;
                        }
                        itemCode = optStr(body, rs.getString("item_code"), "code", "item_code");
                        name = optStr(body, rs.getString("item_name"), "name", "item_name");
                        category = optStr(body, rs.getString("category"), "category");
                        qty = Math.max(0, optInt(body, rs.getInt("quantity_in_stock"), "qty", "quantity_in_stock"));
                        reorder = Math.max(1, optInt(body, rs.getInt("reorder_threshold"), "reorderLevel", "reorder_threshold"));
                    }
                    String updSql = "UPDATE inventory SET item_code = ?, item_name = ?, category = ?, quantity_in_stock = ?, reorder_threshold = ? WHERE item_id = ?";
                    try (PreparedStatement upd = conn.prepareStatement(updSql)) {
                        upd.setString(1, itemCode);
                        upd.setString(2, name);
                        upd.setString(3, category);
                        upd.setInt(4, qty);
                        upd.setInt(5, reorder);
                        upd.setInt(6, id);
                        upd.executeUpdate();
                    }
                    sendJson(exchange, 200, fetchSingle(conn, "SELECT * FROM inventory WHERE item_id = ?", id, DatabaseManager::readInventoryRow));
                    break;
                }
                case "DELETE": {
                    if (id == null) {
                        sendError(exchange, 400, "Inventory item ID is required in URL.");
                        return;
                    }
                    deleteById(exchange, conn, "DELETE FROM inventory WHERE item_id = ?", id, "Inventory item");
                    break;
                }
                default:
                    sendError(exchange, 405, "Method not allowed: " + method);
            }
        }
    }

    /* ================= TABLE 7: ANNOUNCEMENTS CRUD ================= */
    private static void handleAnnouncementsCrud(HttpExchange exchange, String method, Integer id) throws IOException, SQLException {
        try (Connection conn = getConnection()) {
            switch (method) {
                case "GET": {
                    if (id == null) {
                        String sql = "SELECT * FROM announcements ORDER BY notice_id DESC";
                        try (PreparedStatement stmt = conn.prepareStatement(sql); ResultSet rs = stmt.executeQuery()) {
                            List<Map<String, Object>> list = new ArrayList<>();
                            while (rs.next()) {
                                list.add(readAnnouncementRow(rs));
                            }
                            sendJson(exchange, 200, list);
                        }
                    } else {
                        String sql = "SELECT * FROM announcements WHERE notice_id = ?";
                        try (PreparedStatement stmt = conn.prepareStatement(sql)) {
                            stmt.setInt(1, id);
                            ResultSet rs = stmt.executeQuery();
                            if (!rs.next()) {
                                sendError(exchange, 404, "Announcement not found.");
                                return;
                            }
                            sendJson(exchange, 200, readAnnouncementRow(rs));
                        }
                    }
                    break;
                }
                case "POST": {
                    Map<String, Object> body = readJsonBody(exchange);
                    String title = reqStr(body, "title");
                    String noticeBody = reqStr(body, "body");
                    String author = optStr(body, "Hospital Admin", "author", "posted_by");

                    String sql = "INSERT INTO announcements (title, body, posted_by) VALUES (?, ?, ?)";
                    try (PreparedStatement stmt = conn.prepareStatement(sql, Statement.RETURN_GENERATED_KEYS)) {
                        stmt.setString(1, title);
                        stmt.setString(2, noticeBody);
                        stmt.setString(3, author);
                        stmt.executeUpdate();
                        int newId = getGeneratedId(stmt);
                        sendJson(exchange, 201, fetchSingle(conn, "SELECT * FROM announcements WHERE notice_id = ?", newId, DatabaseManager::readAnnouncementRow));
                    }
                    break;
                }
                case "PUT": {
                    if (id == null) {
                        sendError(exchange, 400, "Announcement ID is required in URL.");
                        return;
                    }
                    Map<String, Object> body = readJsonBody(exchange);
                    String title, noticeBody, author;
                    try (PreparedStatement sel = conn.prepareStatement("SELECT * FROM announcements WHERE notice_id = ?")) {
                        sel.setInt(1, id);
                        ResultSet rs = sel.executeQuery();
                        if (!rs.next()) {
                            sendError(exchange, 404, "Announcement not found.");
                            return;
                        }
                        title = optStr(body, rs.getString("title"), "title");
                        noticeBody = optStr(body, rs.getString("body"), "body");
                        author = optStr(body, rs.getString("posted_by"), "author", "posted_by");
                    }
                    String updSql = "UPDATE announcements SET title = ?, body = ?, posted_by = ? WHERE notice_id = ?";
                    try (PreparedStatement upd = conn.prepareStatement(updSql)) {
                        upd.setString(1, title);
                        upd.setString(2, noticeBody);
                        upd.setString(3, author);
                        upd.setInt(4, id);
                        upd.executeUpdate();
                    }
                    sendJson(exchange, 200, fetchSingle(conn, "SELECT * FROM announcements WHERE notice_id = ?", id, DatabaseManager::readAnnouncementRow));
                    break;
                }
                case "DELETE": {
                    if (id == null) {
                        sendError(exchange, 400, "Announcement ID is required in URL.");
                        return;
                    }
                    deleteById(exchange, conn, "DELETE FROM announcements WHERE notice_id = ?", id, "Announcement");
                    break;
                }
                default:
                    sendError(exchange, 405, "Method not allowed: " + method);
            }
        }
    }

    /* ================= ROW MAPPERS & DB HELPERS ================= */
    @FunctionalInterface
    private interface RowMapper {

        Map<String, Object> map(ResultSet rs) throws SQLException;
    }

    private static Map<String, Object> fetchSingle(Connection conn, String sql, int id, RowMapper mapper) throws SQLException {
        try (PreparedStatement stmt = conn.prepareStatement(sql)) {
            stmt.setInt(1, id);
            ResultSet rs = stmt.executeQuery();
            return rs.next() ? mapper.map(rs) : new LinkedHashMap<>();
        }
    }

    private static void deleteById(HttpExchange exchange, Connection conn, String sql, int id, String label) throws IOException, SQLException {
        try (PreparedStatement stmt = conn.prepareStatement(sql)) {
            stmt.setInt(1, id);
            int affected = stmt.executeUpdate();
            if (affected == 0) {
                sendError(exchange, 404, label + " not found.");
                return;
            }
            Map<String, Object> res = new LinkedHashMap<>();
            res.put("deleted", true);
            res.put("id", id);
            sendJson(exchange, 200, res);
        }
    }

    private static int getGeneratedId(PreparedStatement stmt) throws SQLException {
        try (ResultSet keys = stmt.getGeneratedKeys()) {
            if (keys.next()) {
                return keys.getInt(1);
            }
        }
        return 0;
    }

    private static boolean codeExists(Connection conn, String table, String codeCol, String code) throws SQLException {
        String sql = "SELECT 1 FROM " + table + " WHERE " + codeCol + " = ? LIMIT 1";
        try (PreparedStatement stmt = conn.prepareStatement(sql)) {
            stmt.setString(1, code);
            ResultSet rs = stmt.executeQuery();
            return rs.next();
        }
    }

    private static String generateUniqueCode(Connection conn, String table, String codeCol, String idCol, String prefix, int base) throws SQLException {
        int nextNum = base;
        String sql = "SELECT COALESCE(MAX(" + idCol + "), 0) FROM " + table;
        try (PreparedStatement stmt = conn.prepareStatement(sql); ResultSet rs = stmt.executeQuery()) {
            if (rs.next()) {
                nextNum = base + rs.getInt(1);
            }
        }
        String candidate = prefix + nextNum;
        while (codeExists(conn, table, codeCol, candidate)) {
            nextNum++;
            candidate = prefix + nextNum;
        }
        return candidate;
    }

    private static Map<String, Object> userMap(int id, String name, String email, String role, String hospital, boolean verified, Timestamp createdAt) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("id", id);
        m.put("name", name);
        m.put("email", email);
        m.put("role", role);
        m.put("hospital", hospital);
        m.put("verified", verified);
        if (createdAt != null) {
            m.put("createdAt", createdAt.toString());
        }
        return m;
    }

    private static Map<String, Object> readUserRow(ResultSet rs) throws SQLException {
        return userMap(
                rs.getInt("user_id"),
                rs.getString("full_name"),
                rs.getString("email"),
                rs.getString("role"),
                rs.getString("hospital_name"),
                rs.getInt("is_verified") == 1,
                rs.getTimestamp("created_at")
        );
    }

    private static Map<String, Object> readStaffRow(ResultSet rs) throws SQLException {
        String dutyStatus = rs.getString("duty_status");
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("id", rs.getInt("staff_id"));
        m.put("staffId", rs.getString("staff_code"));
        m.put("name", rs.getString("full_name"));
        m.put("role", rs.getString("designation"));
        m.put("specialization", rs.getString("specialization"));
        m.put("hospital", rs.getString("hospital_name"));
        m.put("phone", rs.getString("contact_number"));
        m.put("onDuty", "On Duty".equalsIgnoreCase(dutyStatus));
        m.put("dutyStatus", dutyStatus);
        Timestamp ts = rs.getTimestamp("created_at");
        if (ts != null) {
            m.put("createdAt", ts.toString());
        }
        return m;
    }

    private static Map<String, Object> readPatientRow(ResultSet rs) throws SQLException {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("id", rs.getInt("patient_id"));
        m.put("mrNumber", rs.getString("mr_number"));
        m.put("name", rs.getString("full_name"));
        m.put("cnic", rs.getString("cnic_or_phone"));
        m.put("age", rs.getInt("age"));
        m.put("gender", rs.getString("gender"));
        m.put("visitType", rs.getString("visit_type"));
        m.put("stayDays", rs.getInt("length_of_stay_days"));
        m.put("department", rs.getString("department"));
        m.put("doctor", rs.getString("assigned_doctor"));
        m.put("hospital", rs.getString("hospital_name"));
        m.put("date", rs.getString("visit_date"));
        m.put("status", rs.getString("status"));
        Timestamp ts = rs.getTimestamp("created_at");
        if (ts != null) {
            m.put("createdAt", ts.toString());
        }
        return m;
    }

    private static Map<String, Object> readLabRow(ResultSet rs) throws SQLException {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("id", rs.getInt("lab_id"));
        m.put("testId", rs.getString("test_code"));
        m.put("patient", rs.getString("patient_ref"));
        m.put("testName", rs.getString("test_name"));
        m.put("status", rs.getString("status"));
        Timestamp ts = rs.getTimestamp("ordered_at");
        if (ts != null) {
            m.put("orderedAt", ts.toString());
        }
        return m;
    }

    private static Map<String, Object> readPrescriptionRow(ResultSet rs) throws SQLException {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("id", rs.getInt("rx_id"));
        m.put("rxId", rs.getString("rx_code"));
        m.put("patient", rs.getString("patient_ref"));
        m.put("medication", rs.getString("medication_dosage"));
        m.put("status", rs.getString("status"));
        Timestamp ts = rs.getTimestamp("issued_at");
        if (ts != null) {
            m.put("issuedAt", ts.toString());
        }
        return m;
    }

    private static Map<String, Object> readInventoryRow(ResultSet rs) throws SQLException {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("id", rs.getInt("item_id"));
        m.put("code", rs.getString("item_code"));
        m.put("name", rs.getString("item_name"));
        m.put("category", rs.getString("category"));
        m.put("qty", rs.getInt("quantity_in_stock"));
        m.put("reorderLevel", rs.getInt("reorder_threshold"));
        Timestamp ts = rs.getTimestamp("updated_at");
        if (ts != null) {
            m.put("updatedAt", ts.toString());
        }
        return m;
    }

    private static Map<String, Object> readAnnouncementRow(ResultSet rs) throws SQLException {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("id", rs.getInt("notice_id"));
        m.put("title", rs.getString("title"));
        m.put("body", rs.getString("body"));
        m.put("author", rs.getString("posted_by"));
        Timestamp ts = rs.getTimestamp("created_at");
        m.put("timestamp", ts != null ? ts.toString() : "");
        return m;
    }

    private static String resolveDutyStatus(Map<String, Object> body, String fallback) {
        String explicit = optStr(body, null, "dutyStatus", "duty_status");
        if (explicit != null && !explicit.isEmpty()) {
            return "Off Duty".equalsIgnoreCase(explicit) ? "Off Duty" : "On Duty";
        }
        if (body.containsKey("onDuty") && body.get("onDuty") instanceof Boolean) {
            return (Boolean) body.get("onDuty") ? "On Duty" : "Off Duty";
        }
        return fallback;
    }

    /* ================= REQUEST / RESPONSE & LIGHTWEIGHT JSON ================= */
    private static Map<String, Object> readJsonBody(HttpExchange exchange) throws IOException {
        try (InputStream is = exchange.getRequestBody()) {
            String raw = new String(is.readAllBytes(), StandardCharsets.UTF_8).trim();
            if (raw.isEmpty()) {
                return new LinkedHashMap<>();
            }
            Object parsed = new JsonParser(raw).parseValue();
            if (!(parsed instanceof Map)) {
                throw new IllegalArgumentException("Expected a JSON object body.");
            }
            @SuppressWarnings("unchecked")
            Map<String, Object> map = (Map<String, Object>) parsed;
            return map;
        }
    }

    private static String reqStr(Map<String, Object> body, String... keys) {
        String val = optStr(body, null, keys);
        if (val == null || val.trim().isEmpty()) {
            throw new IllegalArgumentException("Missing required field: " + keys[0]);
        }
        return val.trim();
    }

    private static String optStr(Map<String, Object> body, String fallback, String... keys) {
        for (String k : keys) {
            if (body.containsKey(k) && body.get(k) != null) {
                return String.valueOf(body.get(k)).trim();
            }
        }
        return fallback;
    }

    private static int reqInt(Map<String, Object> body, String... keys) {
        Integer val = null;
        for (String k : keys) {
            if (body.containsKey(k) && body.get(k) != null) {
                Object o = body.get(k);
                if (o instanceof Number) {
                    val = ((Number) o).intValue();
                    break;
                }
                try {
                    val = Integer.parseInt(String.valueOf(o).trim());
                    break;
                } catch (NumberFormatException ignored) {
                    throw new IllegalArgumentException("Invalid integer for field: " + k);
                }
            }
        }
        if (val == null) {
            throw new IllegalArgumentException("Missing required integer field: " + keys[0]);
        }
        return val;
    }

    private static int optInt(Map<String, Object> body, int fallback, String... keys) {
        for (String k : keys) {
            if (body.containsKey(k) && body.get(k) != null) {
                Object o = body.get(k);
                if (o instanceof Number) {
                    return ((Number) o).intValue();
                }
                try {
                    return Integer.parseInt(String.valueOf(o).trim());
                } catch (NumberFormatException ignored) {
                    throw new IllegalArgumentException("Invalid integer for field: " + k);
                }
            }
        }
        return fallback;
    }

    private static boolean optBool(Map<String, Object> body, boolean fallback, String... keys) {
        for (String k : keys) {
            if (body.containsKey(k) && body.get(k) != null) {
                Object o = body.get(k);
                if (o instanceof Boolean) {
                    return (Boolean) o;
                }
                if (o instanceof Number) {
                    return ((Number) o).intValue() != 0;
                }
                String s = String.valueOf(o).trim();
                return "true".equalsIgnoreCase(s) || "1".equals(s);
            }
        }
        return fallback;
    }

    private static void sendError(HttpExchange exchange, int status, String message) throws IOException {
        Map<String, Object> err = new LinkedHashMap<>();
        err.put("error", message);
        sendJson(exchange, status, err);
    }

    private static void sendJson(HttpExchange exchange, int status, Object data) throws IOException {
        byte[] bytes = toJson(data).getBytes(StandardCharsets.UTF_8);
        exchange.sendResponseHeaders(status, bytes.length);
        try (OutputStream os = exchange.getResponseBody()) {
            os.write(bytes);
        }
    }

    private static String toJson(Object value) {
        if (value == null) {
            return "null";
        }
        if (value instanceof Boolean || value instanceof Number) {
            return value.toString();
        }
        if (value instanceof Map) {
            StringBuilder sb = new StringBuilder("{");
            boolean first = true;
            for (Map.Entry<?, ?> entry : ((Map<?, ?>) value).entrySet()) {
                if (!first) {
                    sb.append(',');
                }
                first = false;
                sb.append(quoteJson(String.valueOf(entry.getKey()))).append(':').append(toJson(entry.getValue()));
            }
            return sb.append('}').toString();
        }
        if (value instanceof List) {
            StringBuilder sb = new StringBuilder("[");
            boolean first = true;
            for (Object item : (List<?>) value) {
                if (!first) {
                    sb.append(',');
                }
                first = false;
                sb.append(toJson(item));
            }
            return sb.append(']').toString();
        }
        return quoteJson(String.valueOf(value));
    }

    private static String quoteJson(String s) {
        StringBuilder sb = new StringBuilder("\"");
        for (int i = 0; i < s.length(); i++) {
            char c = s.charAt(i);
            switch (c) {
                case '"':
                    sb.append("\\\"");
                    break;
                case '\\':
                    sb.append("\\\\");
                    break;
                case '\b':
                    sb.append("\\b");
                    break;
                case '\f':
                    sb.append("\\f");
                    break;
                case '\n':
                    sb.append("\\n");
                    break;
                case '\r':
                    sb.append("\\r");
                    break;
                case '\t':
                    sb.append("\\t");
                    break;
                default:
                    if (c < 0x20) {
                        sb.append(String.format("\\u%04x", (int) c));
                    } else {
                        sb.append(c);
                    }
            }
        }
        return sb.append('"').toString();
    }

    private static final class JsonParser {

        private final String src;
        private int pos = 0;

        JsonParser(String src) {
            this.src = src;
        }

        Object parseValue() {
            skipWhitespace();
            if (pos >= src.length()) {
                throw new IllegalArgumentException("Unexpected end of JSON.");
            }
            char c = src.charAt(pos);
            if (c == '{') {
                return parseObject();
            }
            if (c == '[') {
                return parseArray();
            }
            if (c == '"') {
                return parseString();
            }
            if (c == 't' || c == 'f') {
                return parseBoolean();
            }
            if (c == 'n') {
                return parseNull();
            }
            if (c == '-' || Character.isDigit(c)) {
                return parseNumber();
            }
            throw new IllegalArgumentException("Invalid JSON character at position " + pos + ": " + c);
        }

        private Map<String, Object> parseObject() {
            Map<String, Object> map = new LinkedHashMap<>();
            pos++; // '{'
            skipWhitespace();
            if (peek('}')) {
                pos++;
                return map;
            }
            while (true) {
                skipWhitespace();
                if (!peek('"')) {
                    throw new IllegalArgumentException("Expected string key at position " + pos);
                }
                String key = parseString();
                skipWhitespace();
                expect(':');
                Object val = parseValue();
                map.put(key, val);
                skipWhitespace();
                if (peek('}')) {
                    pos++;
                    break;
                }
                expect(',');
            }
            return map;
        }

        private List<Object> parseArray() {
            List<Object> list = new ArrayList<>();
            pos++; // '['
            skipWhitespace();
            if (peek(']')) {
                pos++;
                return list;
            }
            while (true) {
                list.add(parseValue());
                skipWhitespace();
                if (peek(']')) {
                    pos++;
                    break;
                }
                expect(',');
            }
            return list;
        }

        private String parseString() {
            pos++; // '"'
            StringBuilder sb = new StringBuilder();
            while (pos < src.length()) {
                char c = src.charAt(pos++);
                if (c == '"') {
                    return sb.toString();
                }
                if (c == '\\') {
                    if (pos >= src.length()) {
                        throw new IllegalArgumentException("Unterminated escape sequence.");
                    }
                    char esc = src.charAt(pos++);
                    switch (esc) {
                        case '"':
                            sb.append('"');
                            break;
                        case '\\':
                            sb.append('\\');
                            break;
                        case '/':
                            sb.append('/');
                            break;
                        case 'b':
                            sb.append('\b');
                            break;
                        case 'f':
                            sb.append('\f');
                            break;
                        case 'n':
                            sb.append('\n');
                            break;
                        case 'r':
                            sb.append('\r');
                            break;
                        case 't':
                            sb.append('\t');
                            break;
                        case 'u':
                            if (pos + 4 > src.length()) {
                                throw new IllegalArgumentException("Invalid unicode escape.");
                            }
                            sb.append((char) Integer.parseInt(src.substring(pos, pos + 4), 16));
                            pos += 4;
                            break;
                        default:
                            throw new IllegalArgumentException("Invalid JSON escape: \\" + esc);
                    }
                } else {
                    sb.append(c);
                }
            }
            throw new IllegalArgumentException("Unterminated JSON string.");
        }

        private Boolean parseBoolean() {
            if (src.startsWith("true", pos)) {
                pos += 4;
                return Boolean.TRUE;
            }
            if (src.startsWith("false", pos)) {
                pos += 5;
                return Boolean.FALSE;
            }
            throw new IllegalArgumentException("Invalid boolean at position " + pos);
        }

        private Object parseNull() {
            if (src.startsWith("null", pos)) {
                pos += 4;
                return null;
            }
            throw new IllegalArgumentException("Invalid null literal at position " + pos);
        }

        private Number parseNumber() {
            int start = pos;
            if (src.charAt(pos) == '-') {
                pos++;
            }
            while (pos < src.length() && Character.isDigit(src.charAt(pos))) {
                pos++;
            }
            boolean isFloat = false;
            if (pos < src.length() && src.charAt(pos) == '.') {
                isFloat = true;
                pos++;
                while (pos < src.length() && Character.isDigit(src.charAt(pos))) {
                    pos++;
                }
            }
            if (pos < src.length() && (src.charAt(pos) == 'e' || src.charAt(pos) == 'E')) {
                isFloat = true;
                pos++;
                if (pos < src.length() && (src.charAt(pos) == '+' || src.charAt(pos) == '-')) {
                    pos++;
                }
                while (pos < src.length() && Character.isDigit(src.charAt(pos))) {
                    pos++;
                }
            }
            String numStr = src.substring(start, pos);
            if (isFloat) {
                return Double.parseDouble(numStr);
            }
            long lv = Long.parseLong(numStr);
            if (lv >= Integer.MIN_VALUE && lv <= Integer.MAX_VALUE) {
                return (int) lv;
            }
            return lv;
        }

        private void skipWhitespace() {
            while (pos < src.length() && Character.isWhitespace(src.charAt(pos))) {
                pos++;
            }
        }

        private boolean peek(char expected) {
            return pos < src.length() && src.charAt(pos) == expected;
        }

        private void expect(char expected) {
            if (pos >= src.length() || src.charAt(pos) != expected) {
                throw new IllegalArgumentException("Expected '" + expected + "' at position " + pos);
            }
            pos++;
        }
    }
}
