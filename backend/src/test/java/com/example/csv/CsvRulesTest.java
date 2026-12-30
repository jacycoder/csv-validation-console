package com.example.csv;

import org.junit.jupiter.api.Test;
import java.nio.charset.StandardCharsets;
import java.util.List;
import static org.junit.jupiter.api.Assertions.*;

class CsvRulesTest {
    final CsvValidator parser = new CsvValidator();
    byte[] b(String s) { return s.getBytes(StandardCharsets.UTF_8); }
    List<CsvValidator.ValidatedRecord> parse(String rows) { return parser.validate(b("name,email,department\n" + rows)); }
    @Test void multipleErrorsAndEmptyEmailDoNotReportFormat() {
        var r = parse(",, \n").getFirst();
        assertEquals(List.of("姓名不能为空", "邮箱不能为空"),r.errors());
        assertEquals(1,r.recordNo());
    }
    @Test void invalidDoesNotClaimEmailAndDuplicatesIgnoreCaseAndWhitespace() {
        var rows = parse(",A@example.com,研发\n张三, a@example.com ,\n李四,A@EXAMPLE.COM,\n, a@example.com ,\n");
        assertEquals(List.of(false,true,false,false), rows.stream().map(CsvValidator.ValidatedRecord::isValid).toList());
        assertEquals(List.of("邮箱重复"),rows.get(2).errors());
        assertEquals(List.of("姓名不能为空"),rows.get(3).errors());
        assertEquals("a@example.com",rows.get(1).email());
    }
    @Test void reorderedBomAndExtraColumnsAreSupported() {
        var r = parser.validate(b("\uFEFFemail,department,name,other\n a@b.cn , 研发 , 张三 ,x\n")).getFirst();
        assertEquals("张三",r.name()); assertEquals("a@b.cn",r.email()); assertEquals("研发",r.department()); assertTrue(r.isValid());
    }
    @Test void blankPhysicalLinesSkipButQuotedBlankAndCommaRecordsDoNot() {
        var rows = parse("\n  \n,, \n\"first\n\nsecond\",a@b.cn,研发\n\"\",,\n");
        assertEquals(3, rows.size()); assertEquals(List.of(1,2,3), rows.stream().map(CsvValidator.ValidatedRecord::recordNo).toList());
        assertEquals("first\n\nsecond", rows.get(1).name()); assertEquals(List.of("姓名不能为空","邮箱不能为空"), rows.getFirst().errors());
    }
    @Test void csvEscapedQuotesAndCommaArePreserved() {
        var r = parse("\"孙七,\"\"实习\"\"\",s@b.cn,\n").getFirst();
        assertEquals("孙七,\"实习\"",r.name()); assertTrue(r.isValid());
    }
    @Test void headerOnlyWorks() { assertTrue(parser.validate(b("name,email,department\n")).isEmpty()); }
    @Test void rejectsEmptyMissingOrDuplicateHeaderInvalidEncodingAndMalformedRows() {
        assertEquals("EMPTY_FILE", assertThrows(ApiException.class, () -> parser.validate(new byte[0])).code);
        assertEquals("EMPTY_FILE", assertThrows(ApiException.class, () -> parser.validate(b("\nname,email,department\n"))).code);
        assertEquals("MISSING_REQUIRED_COLUMNS", assertThrows(ApiException.class, () -> parser.validate(b("name,email\n"))).code);
        assertEquals("MISSING_REQUIRED_COLUMNS", assertThrows(ApiException.class, () -> parser.validate(b("Name,email,department\n"))).code);
        assertEquals("DUPLICATE_HEADER", assertThrows(ApiException.class, () -> parser.validate(b("name,name,email,department\n"))).code);
        assertEquals("INVALID_ENCODING", assertThrows(ApiException.class, () -> parser.validate(new byte[]{(byte)0xFF})).code);
        assertEquals("INVALID_CSV", assertThrows(ApiException.class, () -> parse("\"unfinished,a@b.cn,\n")).code);
        assertEquals("INVALID_CSV", assertThrows(ApiException.class, () -> parse("a,b\n")).code);
    }
    @Test void thousandRowsAreHandled() {
        var input = new StringBuilder();
        for (int i=0;i<1000;i++) input.append("name,").append(i).append("@example.com,\n");
        var rows = parse(input.toString()); assertEquals(1000, rows.size()); assertTrue(rows.stream().allMatch(CsvValidator.ValidatedRecord::isValid));
    }
    @Test void unicodeSpacesAndCrOnlyBoundariesAreHandled() {
        var rows = parser.validate(b("name,email,department\r\u00a0\r 张三\u00a0,\u00a0a@b.cn\u00a0,研发\r"));
        assertEquals(1, rows.size()); assertEquals("张三", rows.getFirst().name()); assertEquals("a@b.cn", rows.getFirst().email());
        assertEquals("EMPTY_FILE", assertThrows(ApiException.class, () -> parser.validate(b("\rname,email,department\r"))).code);
    }
}
