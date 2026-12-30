# CSV 数据校验台

用于人员名单的批量校验、错误定位、分类导出与历史查询。React + TypeScript 前端通过 REST API 访问 Java 21 / Spring Boot 服务。企业部署连接 MySQL 8.4，开发与回归测试可用 SQLite。

当前按共享访问设计，尚未接入登录、权限和部门隔离。能访问服务的用户都可以查看和下载历史。默认预览及 Compose 端口仅绑定回环地址。

[性能对比与验收结果](docs/性能与验收.md) · [技术设计](docs/技术设计文档.md) · [AI 使用记录](AI_USAGE.md)

## 环境

- Java 21，Maven 3.9 或更高版本；后端使用 Spring Boot 3.4.5、SQLite JDBC 和 Apache Commons CSV，具体版本见 `backend/pom.xml`。
- Node.js 20.19+ 或 22.12+，npm；前端使用 React 18、TypeScript 和 Vite，版本及依赖锁见 `frontend/package.json`、`package-lock.json`。
- 运行浏览器端集成测试需要 Chrome，或通过 Playwright 安装 Chromium。
- 本次实际验证环境：macOS Apple Silicon、Java 21.0.12.1、Maven 3.10.0、Node.js 24.20.0、npm 11.19.0、Google Chrome。

首次构建需要访问 Maven Central 和 npm registry。应用首次连接时自动建表。

## 企业部署

先在项目根目录构建前端，再构建后端。Maven 会把前端产物打入同一个 JAR，部署时只需运行 Java 服务。重新构建前请先停止使用目标 JAR 的进程，或在独立目录打包。

```bash
npm ci --prefix frontend
npm run build --prefix frontend
mvn -f backend/pom.xml clean verify
```

准备已创建的 MySQL 8.4 数据库，应用账号需能建表、查询及写入。通过环境注入 `MYSQL_USER`、`MYSQL_PASSWORD`，然后在项目根目录执行以下命令。数据库地址按环境调整，默认端口 3306，可用 `MYSQL_PORT` 修改。

```bash
SPRING_PROFILES_ACTIVE=mysql MYSQL_HOST=127.0.0.1 MYSQL_DATABASE=csv_console java -jar backend/target/csv-validation-console-1.0.0.jar
```

访问 <http://127.0.0.1:8080/>。可通过 `SERVER_ADDRESS`、`SERVER_PORT` 和 `DB_POOL_SIZE` 配置监听地址、服务端口和 MySQL 连接池大小。MySQL 模式启用批量 SQL 重写和响应压缩。切换数据库不会自动迁移已有 SQLite 历史。

也可使用项目根目录的 Dockerfile 和 compose.yaml。设置非空环境变量 `MYSQL_PASSWORD` 后，执行 `docker compose up --build -d`，使用独立的 MySQL 数据卷和应用服务。宿主机访问端口由 `APP_PORT` 指定，默认 8080。执行 `docker compose down` 停止服务并保留数据卷。此部署方式尚未在本机实际运行。

## 开发环境启动

在两个终端中分别运行：

```bash
# 终端 1：在项目根目录启动后端，默认端口 8080
cd backend
mvn spring-boot:run
```

```bash
# 终端 2：在项目根目录启动前端，默认端口 5173
cd frontend
npm ci
npm run dev
```

浏览器访问 Vite 启动日志中的地址，默认是 <http://localhost:5173/>。开发代理将 `/api` 转发到 `http://127.0.0.1:8080`，如果默认前端端口被占用，Vite 会在日志显示实际端口。

默认数据库为启动后端时工作目录中的 `csv-validation.db`，也就是按上述命令启动时的 `backend/csv-validation.db`。不要删除该文件，否则历史记录会丢失。可通过环境变量改变数据库位置，例如：

```bash
CSV_DB_URL=jdbc:sqlite:/绝对路径/csv-validation.db mvn spring-boot:run
```

关闭服务可在各自终端按 `Ctrl+C`。测试不会使用或清空该业务数据库。

## 使用

下载模板，选择或拖入 UTF-8 CSV 文件后点击“上传并校验”。文件需包含区分大小写的 `name`、`email`、`department` 表头；`samples/sample.csv` 为题目样例。点击全部、合格、不合格的计数即可筛选，明细每页 20 条，历史每页 10 条；两个下载按钮分别导出带表头的 `valid.csv` 和 `invalid.csv`。历史列表可以打开详情，重启服务后仍可查询和下载。

单个上传文件限制为 10 MB；题目保证的验收规模为不超过 1000 条，这不是额外的记录数硬性限制。

## 运行测试

后端单元测试和基于 Spring Boot、MockMvc、真实临时 SQLite 的接口集成测试：

```bash
cd backend
mvn verify
```

前端构建及真实浏览器端到端测试：

```bash
# 先在 backend 目录执行 mvn verify，生成 E2E 所需的可执行 jar
cd frontend
npm ci
npm run build
npm run e2e
```

端到端测试会自动启动前端、真实 Java 后端并使用系统临时目录中的独立数据库，测试结束清理；需要本机 `15173` 和 `18080` 端口空闲。macOS 默认尝试 `/Applications/Google Chrome.app/Contents/MacOS/Google Chrome`；如 Chrome 在其他位置，可设 `CHROME_PATH`。没有 Chrome 时先执行 `npx playwright install chromium`，再运行 `npm run e2e`。

另可在根目录运行 `node e2e/benchmark.cjs` 进行同机性能测量。对单独的 MySQL 测试环境运行 `CSV_TEST_ORIGIN=http://127.0.0.1:8080 node e2e/concurrent.mjs` 可验证并发批次。该脚本会留下 8 份测试历史，请使用独立测试库，执行期间避免写入其他批次。

## 实际验证结果

2026-12-30 已通过前端类型检查和生产构建、17 项 Java 测试、5 项 Chrome 端到端测试及 MySQL 8 批并发正确性验证。题目样例共 6 条，合格和不合格各 3 条。基准数据、测量方法和适用范围见[性能与验收](docs/性能与验收.md)。

## 实现约定和已知边界

- 必需表头先去除首尾空白、区分大小写；重复必需表头或数据列数与表头不一致时，整份文件失败且不产生成功历史。额外列会被忽略。
- 跳过记录之间的空白物理行；引号内的空白行保留。文件首个物理行为表头，不跳过表头前的空行。字段清理将 Java 的 `Character.isWhitespace` 或 `Character.isSpaceChar` 认定的空白从两端去除。
- 去重只比较此前合格记录，使用 `TreeSet` 和 `String.CASE_INSENSITIVE_ORDER`；输出保留清理后的邮箱大小写。
- 导出 UTF-8 BOM CSV。合格表头为 `name,email,department`；不合格表头为 `record_no,name,email,department,error_reasons`，多条错误使用中文分号分隔。内容包含逗号、引号或换行时由 CSV 写出器转义。
- 明细采用前端分页，下载按批次导出完整分类。请求超时时结果可能已经提交，页面会提示先检查历史记录。
- 已知问题：未引用字段中的裸双引号目前会被当作普通字符接受；上传接口收到错误的 Content-Type 时返回 500，详见[功能验证报告](docs/功能验证报告.md)。
- 自动化测试覆盖需求列举的主要场景，不代表穷尽所有可能的 CSV 输入。系统内的历史没有删除界面，历史保留周期由部署方管理。

## REST API

| 方法 | 路径 | 用途 |
| --- | --- | --- |
| POST | `/api/uploads` | `multipart/form-data` 的 `file` 上传，成功返回 201 和统计及明细 |
| GET | `/api/uploads` | 倒序查询历史，支持 limit 和 before 游标，不传参数仍返回完整列表 |
| GET | `/api/uploads/{id}` | 查询一次上传的统计与明细 |
| GET | `/api/uploads/{id}/valid.csv` | 下载合格记录 |
| GET | `/api/uploads/{id}/invalid.csv` | 下载不合格记录 |

错误返回 JSON：`{"error":{"code":"...","message":"...","details":{}}}`。详细字段和规则见 `docs/技术设计文档.md`。

## 提交说明

初版编码、联调和验证约 14 分钟，本轮优化和验证约 15 分钟，按工作时段估算，不含前期需求设计。具体提交历史见 Git 仓库。
