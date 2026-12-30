package com.example.csv;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest @AutoConfigureMockMvc
class UploadApiTest {
    private static final Path DB;
    static { try { DB = Files.createTempFile("csv-validation-test-", ".db"); DB.toFile().deleteOnExit(); } catch (Exception e) { throw new RuntimeException(e); } }
    @DynamicPropertySource static void properties(DynamicPropertyRegistry r) { r.add("spring.datasource.url", () -> "jdbc:sqlite:" + DB); }
    @Autowired MockMvc mvc;
    @Test void uploadAndFetchSampleThroughRest() throws Exception {
        var f = new MockMultipartFile("file", "sample.csv", "text/csv", CsvValidatorTest.SAMPLE.getBytes(StandardCharsets.UTF_8));
        String response = mvc.perform(multipart("/api/uploads").file(f)).andExpect(status().isCreated())
            .andExpect(jsonPath("$.total_count").value(6)).andExpect(jsonPath("$.valid_count").value(3))
            .andExpect(jsonPath("$.invalid_count").value(3)).andExpect(jsonPath("$.records[2].errors[0]").value("邮箱重复"))
            .andReturn().getResponse().getContentAsString(StandardCharsets.UTF_8);
        long id = new com.fasterxml.jackson.databind.ObjectMapper().readTree(response).get("id").asLong();
        mvc.perform(get("/api/uploads/" + id)).andExpect(status().isOk()).andExpect(jsonPath("$.records[5].name").value("孙七,实习"));
        mvc.perform(get("/api/uploads/" + id + "/valid.csv")).andExpect(status().isOk()).andExpect(content().string(org.hamcrest.Matchers.containsString("\"孙七,实习\"")));
        mvc.perform(get("/api/uploads/" + id + "/invalid.csv")).andExpect(status().isOk()).andExpect(content().string(org.hamcrest.Matchers.containsString("邮箱重复")));
    }

    @Test void errorsDoNotCreateHistoryAndOnlyHeaderIsSuccessful() throws Exception {
        var mapper = new com.fasterxml.jackson.databind.ObjectMapper();
        int before = mapper.readTree(mvc.perform(get("/api/uploads")).andReturn().getResponse().getContentAsString()).get("items").size();
        for (byte[] data : new byte[][] { new byte[0], "name,email\n".getBytes(StandardCharsets.UTF_8), "name,email,department\n\"bad".getBytes(StandardCharsets.UTF_8), new byte[]{(byte)0xff} }) {
            mvc.perform(multipart("/api/uploads").file(new MockMultipartFile("file", "bad.csv", "text/csv", data))).andExpect(status().isBadRequest()).andExpect(jsonPath("$.error.code").exists());
        }
        int after = mapper.readTree(mvc.perform(get("/api/uploads")).andReturn().getResponse().getContentAsString()).get("items").size();
        org.junit.jupiter.api.Assertions.assertEquals(before, after);
        String response = mvc.perform(multipart("/api/uploads").file(new MockMultipartFile("file", "header.csv", "text/csv", "name,email,department\n".getBytes(StandardCharsets.UTF_8))))
            .andExpect(status().isCreated()).andExpect(jsonPath("$.total_count").value(0)).andExpect(jsonPath("$.records").isEmpty()).andReturn().getResponse().getContentAsString();
        long id = mapper.readTree(response).get("id").asLong();
        mvc.perform(get("/api/uploads/" + id + "/valid.csv")).andExpect(status().isOk()).andExpect(content().string("\uFEFFname,email,department\r\n"));
        mvc.perform(get("/api/uploads/" + id + "/invalid.csv")).andExpect(status().isOk()).andExpect(content().string("\uFEFFrecord_no,name,email,department,error_reasons\r\n"));
    }
    @Test void missingIdReturnsUniform404() throws Exception {
        for (String suffix : new String[]{"", "/valid.csv", "/invalid.csv"})
            mvc.perform(get("/api/uploads/99999999" + suffix)).andExpect(status().isNotFound()).andExpect(jsonPath("$.error.code").value("UPLOAD_NOT_FOUND"));
    }
    @Autowired org.springframework.jdbc.core.JdbcTemplate db;
    @Test void failedDetailInsertRollsBackEntireUpload() throws Exception {
        var mapper = new com.fasterxml.jackson.databind.ObjectMapper();
        int before = mapper.readTree(mvc.perform(get("/api/uploads")).andReturn().getResponse().getContentAsString()).get("items").size();
        db.execute("CREATE TRIGGER fail_test BEFORE INSERT ON validation_record WHEN NEW.record_no=2 BEGIN SELECT RAISE(ABORT, 'test'); END");
        try { mvc.perform(multipart("/api/uploads").file(new MockMultipartFile("file", "sample.csv", "text/csv", CsvValidatorTest.SAMPLE.getBytes(StandardCharsets.UTF_8))))
            .andExpect(status().isInternalServerError()).andExpect(jsonPath("$.error.code").value("STORAGE_ERROR")); }
        finally { db.execute("DROP TRIGGER fail_test"); }
        int after = mapper.readTree(mvc.perform(get("/api/uploads")).andReturn().getResponse().getContentAsString()).get("items").size();
        org.junit.jupiter.api.Assertions.assertEquals(before, after);
    }
    @Test void missingFileAndMultiErrorExport() throws Exception {
        mvc.perform(multipart("/api/uploads")).andExpect(status().isBadRequest()).andExpect(jsonPath("$.error.code").value("FILE_REQUIRED"));
        byte[] content = "name,email,department\n,,\n".getBytes(StandardCharsets.UTF_8);
        String result = mvc.perform(multipart("/api/uploads").file(new MockMultipartFile("file", "bad.csv", "text/csv", content)))
            .andExpect(status().isCreated()).andExpect(jsonPath("$.records[0].errors.length()").value(2)).andReturn().getResponse().getContentAsString();
        long id = new com.fasterxml.jackson.databind.ObjectMapper().readTree(result).get("id").asLong();
        mvc.perform(get("/api/uploads/" + id + "/invalid.csv")).andExpect(status().isOk())
            .andExpect(content().string(org.hamcrest.Matchers.containsString("姓名不能为空；邮箱不能为空")));
    }

    @Test void newestFirstPagesPreserveAllHistoryAndRejectBadRanges() throws Exception {
        var mapper = new com.fasterxml.jackson.databind.ObjectMapper();
        for (String name : new String[] {"previous.csv", "newest.csv"}) {
            mvc.perform(multipart("/api/uploads").file(new MockMultipartFile("file", name, "text/csv",
                    "name,email,department".getBytes(StandardCharsets.UTF_8)))).andExpect(status().isCreated());
        }
        var full = mapper.readTree(mvc.perform(get("/api/uploads")).andReturn().getResponse().getContentAsByteArray());
        int count = full.get("items").size();
        mvc.perform(get("/api/uploads?limit=1")).andExpect(status().isOk())
                .andExpect(jsonPath("$.items.length()").value(1))
                .andExpect(jsonPath("$.items[0].filename").value("newest.csv"))
                .andExpect(jsonPath("$.has_more").value(true));
        long first = full.get("items").get(0).get("id").asLong();
        long penultimate = full.get("items").get(count - 2).get("id").asLong();
        mvc.perform(multipart("/api/uploads").file(new MockMultipartFile("file", "concurrent.csv", "text/csv",
                "name,email,department".getBytes(StandardCharsets.UTF_8)))).andExpect(status().isCreated());
        mvc.perform(get("/api/uploads?limit=1&before=" + first))
                .andExpect(jsonPath("$.items[0].filename").value("previous.csv"));
        mvc.perform(get("/api/uploads?limit=1&before=" + penultimate))
                .andExpect(jsonPath("$.items.length()").value(1))
                .andExpect(jsonPath("$.has_more").value(false));
        for (String query : new String[]{"limit=0", "limit=101", "limit=5&before=-1", "limit=x"}) {
            mvc.perform(get("/api/uploads?" + query)).andExpect(status().isBadRequest())
                    .andExpect(jsonPath("$.error.message").isNotEmpty());
        }
    }

    @Test void rollbackAlsoCoversEarlierJdbcBatches() throws Exception {
        var rows = "name,email,department\n" + "张三,test@example.com,研发\n".repeat(501);
        var before = mvc.perform(get("/api/uploads")).andReturn().getResponse().getContentAsString();
        db.execute("CREATE TRIGGER fail_late BEFORE INSERT ON validation_record WHEN NEW.record_no=501 BEGIN SELECT RAISE(ABORT, 'test'); END");
        try {
            mvc.perform(multipart("/api/uploads").file(new MockMultipartFile("file", "late.csv", "text/csv",
                    rows.getBytes(StandardCharsets.UTF_8)))).andExpect(status().isInternalServerError())
                    .andExpect(jsonPath("$.error.code").value("STORAGE_ERROR"));
        } finally {
            db.execute("DROP TRIGGER fail_late");
        }
        org.junit.jupiter.api.Assertions.assertEquals(before, mvc.perform(get("/api/uploads")).andReturn().getResponse().getContentAsString());
    }
}
