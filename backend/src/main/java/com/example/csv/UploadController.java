package com.example.csv;

import java.io.*;
import java.nio.charset.StandardCharsets;
import java.util.*;
import org.apache.commons.csv.*;
import org.springframework.http.*;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

@RestController
@RequestMapping("/api/uploads")
public class UploadController {
    private final CsvValidator validator;
    private final UploadService uploads;
    public UploadController(CsvValidator validator, UploadService uploads) { this.validator=validator; this.uploads=uploads; }
    @PostMapping(consumes=MediaType.MULTIPART_FORM_DATA_VALUE)
    public ResponseEntity<UploadService.Detail> upload(@RequestPart(value="file", required=false) MultipartFile file) throws IOException {
        if (file == null) throw new ApiException(HttpStatus.BAD_REQUEST,"FILE_REQUIRED","请先选择 CSV 文件");
        String filename = Optional.ofNullable(file.getOriginalFilename()).orElse("upload.csv").replace('\\','/');
        filename = filename.substring(filename.lastIndexOf('/') + 1);
        if (filename.isBlank()) filename = "upload.csv";
        var rows = validator.validate(file.getBytes());
        return ResponseEntity.status(HttpStatus.CREATED).body(uploads.save(filename, rows));
    }
    @GetMapping public Map<String, Object> list() { return Map.of("items", uploads.list()); }
    @GetMapping("/{id}") public UploadService.Detail detail(@PathVariable long id) { return uploads.get(id); }
    @GetMapping("/{id}/{kind:valid|invalid}.csv")
    public ResponseEntity<byte[]> download(@PathVariable long id, @PathVariable String kind) throws IOException {
        var detail = uploads.get(id); boolean valid = kind.equals("valid");
        StringWriter result = new StringWriter(); result.write('\uFEFF');
        try (CSVPrinter csv = new CSVPrinter(result, CSVFormat.RFC4180)) {
            if (valid) csv.printRecord("name", "email", "department");
            else csv.printRecord("record_no", "name", "email", "department", "error_reasons");
            for (var row : detail.records()) if (row.isValid() == valid) {
                if (valid) csv.printRecord(row.name(),row.email(),row.department());
                else csv.printRecord(row.recordNo(),row.name(),row.email(),row.department(),String.join("；", row.errors()));
            }
        }
        return ResponseEntity.ok().contentType(new MediaType("text","csv",StandardCharsets.UTF_8))
            .header(HttpHeaders.CONTENT_DISPOSITION, "attachment; filename=\"" + kind + ".csv\"")
            .body(result.toString().getBytes(StandardCharsets.UTF_8));
    }
}
