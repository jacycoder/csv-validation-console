package com.example.csv;

import java.io.StringReader;
import java.nio.ByteBuffer;
import java.nio.charset.CharacterCodingException;
import java.nio.charset.CodingErrorAction;
import java.nio.charset.StandardCharsets;
import java.util.*;
import java.util.regex.Pattern;
import org.apache.commons.csv.*;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;

@Component
public class CsvValidator {
    private static final Pattern EMAIL = Pattern.compile("^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$", Pattern.UNICODE_CHARACTER_CLASS);
    private static final List<String> REQUIRED = List.of("name", "email", "department");
    public record ValidatedRecord(int recordNo, String name, String email, String department, boolean isValid, List<String> errors) {}
    private static ApiException failure(String code, String msg) { return new ApiException(HttpStatus.BAD_REQUEST, code, msg); }

    public List<ValidatedRecord> validate(byte[] data) {
        if (data.length == 0) throw failure("EMPTY_FILE", "文件为空或缺少有效表头");
        String text;
        try {
            text = StandardCharsets.UTF_8.newDecoder().onMalformedInput(CodingErrorAction.REPORT)
                .onUnmappableCharacter(CodingErrorAction.REPORT).decode(ByteBuffer.wrap(data)).toString();
        } catch (CharacterCodingException e) { throw failure("INVALID_ENCODING", "文件编码不是有效的 UTF-8，请重新保存后上传"); }
        if (text.startsWith("\uFEFF")) text = text.substring(1);
        int lineEnd = 0;
        while (lineEnd < text.length() && text.charAt(lineEnd) != '\r' && text.charAt(lineEnd) != '\n') lineEnd++;
        String first = text.substring(0, lineEnd);
        if (stripWhitespace(first).isEmpty()) throw failure("EMPTY_FILE", "文件为空或缺少有效表头");
        text = removeBoundaryBlankLines(text);
        try (CSVParser parser = CSVFormat.RFC4180.builder().setIgnoreEmptyLines(false).get().parse(new StringReader(text))) {
            Iterator<CSVRecord> it = parser.iterator();
            if (!it.hasNext()) throw failure("EMPTY_FILE", "文件为空或缺少有效表头");
            CSVRecord header = it.next();
            Map<String, Integer> positions = new HashMap<>();
            for (int i = 0; i < header.size(); i++) {
                String name = stripWhitespace(header.get(i));
                if (REQUIRED.contains(name) && positions.containsKey(name)) throw failure("DUPLICATE_HEADER", "必需表头重复：" + name);
                positions.putIfAbsent(name, i);
            }
            List<String> missing = REQUIRED.stream().filter(k -> !positions.containsKey(k)).toList();
            if (!missing.isEmpty()) throw new ApiException(HttpStatus.BAD_REQUEST, "MISSING_REQUIRED_COLUMNS", "CSV 缺少必需表头：" + String.join("、", missing), Map.of("columns", missing));
            List<ValidatedRecord> records = new ArrayList<>();
            List<String> usedEmails = new ArrayList<>();
            while (it.hasNext()) {
                CSVRecord row = it.next();
                if (row.size() != header.size()) throw failure("INVALID_CSV", "CSV 格式有误，请检查引号和列数");
                String name = stripWhitespace(row.get(positions.get("name")));
                String email = stripWhitespace(row.get(positions.get("email")));
                String dept = stripWhitespace(row.get(positions.get("department")));
                List<String> errors = new ArrayList<>();
                if (name.isEmpty()) errors.add("姓名不能为空");
                if (email.isEmpty()) errors.add("邮箱不能为空");
                else if (!EMAIL.matcher(email).matches()) errors.add("邮箱格式不正确");
                if (errors.isEmpty() && usedEmails.stream().anyMatch(email::equalsIgnoreCase)) errors.add("邮箱重复");
                if (errors.isEmpty()) usedEmails.add(email);
                records.add(new ValidatedRecord(records.size() + 1, name, email, dept, errors.isEmpty(), List.copyOf(errors)));
            }
            return records;
        } catch (ApiException e) { throw e; }
          catch (Exception e) { throw failure("INVALID_CSV", "CSV 格式有误，请检查引号和列数"); }
    }

    private static String stripWhitespace(String s) {
        int start = 0, end = s.length();
        while (start < end) { int cp = s.codePointAt(start); if (!Character.isWhitespace(cp) && !Character.isSpaceChar(cp)) break; start += Character.charCount(cp); }
        while (end > start) { int cp = s.codePointBefore(end); if (!Character.isWhitespace(cp) && !Character.isSpaceChar(cp)) break; end -= Character.charCount(cp); }
        return s.substring(start, end);
    }

    // Skip only blank physical lines at record boundaries; preserve all quoted content.
    static String removeBoundaryBlankLines(String input) {
        StringBuilder out = new StringBuilder();
        boolean quoted = false, fieldStart = true;
        int pos = 0;
        while (pos < input.length()) {
            int end = pos;
            while (end < input.length() && input.charAt(end) != '\n' && input.charAt(end) != '\r') end++;
            int next = end;
            if (next < input.length() && input.charAt(next) == '\r') next++;
            if (next < input.length() && input.charAt(next) == '\n') next++;
            String line = input.substring(pos, end);
            if (quoted || !stripWhitespace(line).isEmpty()) {
                out.append(input, pos, next);
                for (int i = pos; i < end; i++) {
                    char c = input.charAt(i);
                    if (quoted) {
                        if (c == '"') {
                            if (i + 1 < end && input.charAt(i + 1) == '"') i++;
                            else { quoted = false; fieldStart = false; }
                        }
                    } else if (c == ',' ) fieldStart = true;
                    else if (c == '"' && fieldStart) { quoted = true; fieldStart = false; }
                    else fieldStart = false;
                }
                if (!quoted) fieldStart = true;
            }
            pos = next;
        }
        return out.toString();
    }
}
