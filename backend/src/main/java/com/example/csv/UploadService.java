package com.example.csv;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Instant;
import java.time.format.DateTimeFormatter;
import java.time.temporal.ChronoUnit;
import java.util.*;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class UploadService {
    private final JdbcTemplate db;
    private final ObjectMapper json;
    public UploadService(JdbcTemplate db, ObjectMapper json) { this.db = db; this.json = json; }
    public record Batch(long id, String filename, String uploadedAt, int totalCount, int validCount, int invalidCount) {}
    public record Detail(long id, String filename, String uploadedAt, int totalCount, int validCount, int invalidCount, List<CsvValidator.ValidatedRecord> records) {}

    @Transactional
    public Detail save(String filename, List<CsvValidator.ValidatedRecord> records) {
        int total = records.size(), valid = (int) records.stream().filter(CsvValidator.ValidatedRecord::isValid).count();
        String time = new java.time.format.DateTimeFormatterBuilder().appendInstant(3).toFormatter().format(Instant.now().truncatedTo(ChronoUnit.MILLIS));
        db.update("INSERT INTO upload_batch(filename,uploaded_at,total_count,valid_count,invalid_count) VALUES (?,?,?,?,?)", filename, time, total, valid, total-valid);
        Long id = db.queryForObject("SELECT last_insert_rowid()", Long.class);
        if (id == null) throw new IllegalStateException("Missing generated ID");
        for (var row : records) db.update("INSERT INTO validation_record(batch_id,record_no,name,email,department,is_valid,errors_json) VALUES (?,?,?,?,?,?,?)", id, row.recordNo(), row.name(), row.email(), row.department(), row.isValid() ? 1 : 0, toJson(row.errors()));
        return new Detail(id, filename, time, total, valid, total-valid, records);
    }
    public List<Batch> list() { return db.query("SELECT * FROM upload_batch ORDER BY uploaded_at DESC,id DESC", (rs,n) -> batch(rs)); }
    public Detail get(long id) {
        List<Batch> batches = db.query("SELECT * FROM upload_batch WHERE id=?", (rs,n) -> batch(rs), id);
        if (batches.isEmpty()) throw new ApiException(HttpStatus.NOT_FOUND,"UPLOAD_NOT_FOUND","未找到该历史记录");
        Batch b = batches.getFirst();
        List<CsvValidator.ValidatedRecord> rows = db.query("SELECT * FROM validation_record WHERE batch_id=? ORDER BY record_no", (rs,n) -> new CsvValidator.ValidatedRecord(rs.getInt("record_no"), rs.getString("name"), rs.getString("email"), rs.getString("department"), rs.getInt("is_valid") == 1, fromJson(rs.getString("errors_json"))), id);
        return new Detail(b.id(), b.filename(), b.uploadedAt(), b.totalCount(), b.validCount(), b.invalidCount(), rows);
    }
    private static Batch batch(ResultSet rs) throws SQLException { return new Batch(rs.getLong("id"),rs.getString("filename"),rs.getString("uploaded_at"),rs.getInt("total_count"),rs.getInt("valid_count"),rs.getInt("invalid_count")); }
    private String toJson(List<String> errors) { try { return json.writeValueAsString(errors); } catch (JsonProcessingException e) { throw new IllegalStateException(e); } }
    private List<String> fromJson(String value) { try { return json.readValue(value, new TypeReference<List<String>>() {}); } catch (JsonProcessingException e) { throw new IllegalStateException(e); } }
}
