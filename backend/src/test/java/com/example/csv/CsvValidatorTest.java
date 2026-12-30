package com.example.csv;

import org.junit.jupiter.api.Test;
import java.nio.charset.StandardCharsets;
import java.util.List;
import static org.junit.jupiter.api.Assertions.*;

class CsvValidatorTest {
    final CsvValidator validator = new CsvValidator();
    static byte[] bytes(String text) { return text.getBytes(StandardCharsets.UTF_8); }
    static final String SAMPLE = """
        name,email,department
        张三,zhangsan@example.com,研发
        李四,lisi@example.com,测试
        王五, ZHANGSAN@example.com ,运营
        ,empty@example.com,研发
        赵六,invalid-email,财务
        "孙七,实习",sunqi@example.com,研发
        """;

    @Test void sampleProducesExpectedRowsAndCounts() {
        var result = validator.validate(bytes(SAMPLE));
        assertEquals(6, result.size());
        assertEquals(List.of(true, true, false, false, false, true), result.stream().map(CsvValidator.ValidatedRecord::isValid).toList());
        assertEquals(List.of("邮箱重复"), result.get(2).errors());
        assertEquals(List.of("姓名不能为空"), result.get(3).errors());
        assertEquals(List.of("邮箱格式不正确"), result.get(4).errors());
        assertEquals("孙七,实习", result.get(5).name());
        assertEquals("ZHANGSAN@example.com", result.get(2).email());
    }
}
