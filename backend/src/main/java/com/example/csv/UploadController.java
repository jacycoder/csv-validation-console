package com.example.csv;

import java.io.*;
import java.nio.charset.StandardCharsets;
import java.util.*;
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
    @GetMapping
    public Map<String, Object> list(@RequestParam(required=false) Integer limit,
                                    @RequestParam(required=false) Long before) {
        if (limit == null && before == null) return Map.of("items", uploads.list());
        if (limit == null || limit < 1 || limit > 100 || (before != null && before <= 0)) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "INVALID_PAGE", "每页可查看 1 到 100 条历史记录，请检查分页参数");
        }
        var items = uploads.list(limit + 1, before);
        boolean more = items.size() > limit;
        return Map.of("items", more ? items.subList(0, limit) : items, "has_more", more);
    }
    @GetMapping("/{id}") public UploadService.Detail detail(@PathVariable long id) { return uploads.get(id); }
    @GetMapping("/{id}/{kind:valid|invalid}.csv")
    public ResponseEntity<byte[]> download(@PathVariable long id, @PathVariable String kind) throws IOException {
        return ResponseEntity.ok().contentType(new MediaType("text","csv",StandardCharsets.UTF_8))
            .header(HttpHeaders.CONTENT_DISPOSITION, "attachment; filename=\"" + kind + ".csv\"")
            .body(uploads.export(id, kind.equals("valid")));
    }
}
