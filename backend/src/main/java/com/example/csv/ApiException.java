package com.example.csv;

import java.util.Map;
import org.springframework.http.HttpStatus;

public class ApiException extends RuntimeException {
    final HttpStatus status;
    final String code;
    final Map<String, Object> details;
    public ApiException(HttpStatus status, String code, String message) { this(status, code, message, Map.of()); }
    public ApiException(HttpStatus status, String code, String message, Map<String, Object> details) {
        super(message); this.status = status; this.code = code; this.details = details;
    }
}
