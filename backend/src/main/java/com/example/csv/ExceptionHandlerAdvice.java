package com.example.csv;

import java.util.Map;
import org.springframework.dao.DataAccessException;
import org.springframework.http.*;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MaxUploadSizeExceededException;

@RestControllerAdvice
public class ExceptionHandlerAdvice {
    @ExceptionHandler(ApiException.class)
    ResponseEntity<?> custom(ApiException e) { return response(e.status,e.code,e.getMessage(),e.details); }
    @ExceptionHandler(MaxUploadSizeExceededException.class)
    ResponseEntity<?> tooLarge() { return response(HttpStatus.PAYLOAD_TOO_LARGE,"FILE_TOO_LARGE","文件超过 10 MB 限制",Map.of()); }
    @ExceptionHandler(DataAccessException.class)
    ResponseEntity<?> storage() { return response(HttpStatus.INTERNAL_SERVER_ERROR,"STORAGE_ERROR","保存或读取结果失败，请稍后重试",Map.of()); }
    @ExceptionHandler(org.springframework.web.method.annotation.MethodArgumentTypeMismatchException.class)
    ResponseEntity<?> invalidParameter() {
        return response(HttpStatus.BAD_REQUEST,"INVALID_PARAMETER","请求参数格式不正确",Map.of());
    }
    @ExceptionHandler(Exception.class)
    ResponseEntity<?> other() { return response(HttpStatus.INTERNAL_SERVER_ERROR,"INTERNAL_ERROR","处理失败，请稍后重试",Map.of()); }
    private ResponseEntity<?> response(HttpStatus status, String code, String message, Map<String,Object> details) {
        return ResponseEntity.status(status).body(Map.of("error",Map.of("code",code,"message",message,"details",details)));
    }
}
