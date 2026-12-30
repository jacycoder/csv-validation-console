package com.example.csv;

import com.example.csv.CsvValidator.ValidatedRecord;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.io.IOException;
import java.io.StringWriter;
import java.nio.charset.StandardCharsets;
import java.sql.ResultSet;
import java.sql.Statement;
import org.springframework.jdbc.support.GeneratedKeyHolder;
import java.sql.SQLException;
import java.time.Instant;
import java.time.format.DateTimeFormatter;
import java.time.format.DateTimeFormatterBuilder;
import java.util.List;
import org.apache.commons.csv.CSVFormat;
import org.apache.commons.csv.CSVPrinter;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class UploadService {
    private static final DateTimeFormatter TIMESTAMP = new DateTimeFormatterBuilder().appendInstant(3).toFormatter();
    private static final String HISTORY = "SELECT * FROM upload_batch ORDER BY uploaded_at DESC,id DESC";
    private static final TypeReference<List<String>> ERRORS = new TypeReference<>() {};
    private static final RowMapper<Batch> SUMMARY = (rs, n) -> new Batch(
            rs.getLong("id"), rs.getString("filename"), rs.getString("uploaded_at"),
            rs.getInt("total_count"), rs.getInt("valid_count"), rs.getInt("invalid_count"));

    private final JdbcTemplate db;
    private final ObjectMapper json;

    public UploadService(JdbcTemplate db, ObjectMapper json) {
        this.db = db;
        this.json = json;
    }

    public record Batch(long id, String filename, String uploadedAt, int totalCount, int validCount, int invalidCount) {}
    public record Detail(long id, String filename, String uploadedAt, int totalCount, int validCount,
                         int invalidCount, List<ValidatedRecord> records) {}

    @Transactional
    public Detail save(String filename, List<ValidatedRecord> records) {
        int total = records.size();
        int valid = (int) records.stream().filter(ValidatedRecord::isValid).count();
        String time = TIMESTAMP.format(Instant.now());
        var keys = new GeneratedKeyHolder();
        db.update(connection -> {
            var ps = connection.prepareStatement("""
                    INSERT INTO upload_batch(filename,uploaded_at,total_count,valid_count,invalid_count)
                    VALUES (?,?,?,?,?)
                    """, Statement.RETURN_GENERATED_KEYS);
            ps.setString(1, filename);
            ps.setString(2, time);
            ps.setInt(3, total);
            ps.setInt(4, valid);
            ps.setInt(5, total - valid);
            return ps;
        }, keys);
        Number key = keys.getKey();
        if (key == null) throw new IllegalStateException("Missing generated ID");
        long id = key.longValue();
        if (!records.isEmpty()) {
            db.batchUpdate("""
                    INSERT INTO validation_record(batch_id,record_no,name,email,department,is_valid,errors_json)
                    VALUES (?,?,?,?,?,?,?)
                    """, records, 500, (ps, row) -> {
                ps.setLong(1, id);
                ps.setInt(2, row.recordNo());
                ps.setString(3, row.name());
                ps.setString(4, row.email());
                ps.setString(5, row.department());
                ps.setInt(6, row.isValid() ? 1 : 0);
                ps.setString(7, toJson(row.errors()));
            });
        }
        return new Detail(id, filename, time, total, valid, total - valid, records);
    }

    public List<Batch> list() {
        return db.query(HISTORY, SUMMARY);
    }

    public List<Batch> list(int limit, Long before) {
        if (before == null) return db.query(HISTORY + " LIMIT ?", SUMMARY, limit);
        // Use the last visible batch as a cursor. Concurrent inserts cannot shift earlier pages.
        Batch cursor = requireBatch(before);
        return db.query("""
                SELECT * FROM upload_batch
                WHERE uploaded_at < ? OR (uploaded_at = ? AND id < ?)
                ORDER BY uploaded_at DESC, id DESC LIMIT ?
                """, SUMMARY, cursor.uploadedAt(), cursor.uploadedAt(), before, limit);
    }

    private Batch requireBatch(long id) {
        var batches = db.query("SELECT * FROM upload_batch WHERE id=?", SUMMARY, id);
        if (batches.isEmpty()) throw new ApiException(HttpStatus.NOT_FOUND, "UPLOAD_NOT_FOUND", "未找到该历史记录");
        return batches.getFirst();
    }

    public Detail get(long id) {
        Batch b = requireBatch(id);
        var rows = db.query("SELECT * FROM validation_record WHERE batch_id=? ORDER BY record_no",
                (rs, n) -> readRow(rs), id);
        return new Detail(id, b.filename(), b.uploadedAt(), b.totalCount(), b.validCount(), b.invalidCount(), rows);
    }

    public byte[] export(long id, boolean valid) throws IOException {
        requireBatch(id);
        var rows = db.query("SELECT * FROM validation_record WHERE batch_id=? AND is_valid=? ORDER BY record_no",
                (rs, n) -> readRow(rs), id, valid ? 1 : 0);
        StringWriter result = new StringWriter();
        result.write('\uFEFF');
        try (CSVPrinter csv = new CSVPrinter(result, CSVFormat.RFC4180)) {
            if (valid) csv.printRecord("name", "email", "department");
            else csv.printRecord("record_no", "name", "email", "department", "error_reasons");
            for (var row : rows) {
                if (valid) csv.printRecord(row.name(), row.email(), row.department());
                else csv.printRecord(row.recordNo(), row.name(), row.email(), row.department(), String.join("；", row.errors()));
            }
        }
        return result.toString().getBytes(StandardCharsets.UTF_8);
    }

    private ValidatedRecord readRow(ResultSet rs) throws SQLException {
        boolean valid = rs.getInt("is_valid") == 1;
        return new ValidatedRecord(rs.getInt("record_no"), rs.getString("name"), rs.getString("email"),
                rs.getString("department"), valid, valid ? List.of() : fromJson(rs.getString("errors_json")));
    }

    private String toJson(List<String> errors) {
        if (errors.isEmpty()) return "[]";
        try { return json.writeValueAsString(errors); }
        catch (JsonProcessingException e) { throw new IllegalStateException(e); }
    }

    private List<String> fromJson(String value) {
        try { return json.readValue(value, ERRORS); }
        catch (JsonProcessingException e) { throw new IllegalStateException(e); }
    }
}
