# CSV 数据校验台

本地单用户人员名单校验工具。React 页面调用 Java REST API，由后端解析 CSV、校验并保存至 SQLite；可筛选、下载结果并查看历史。

## 环境

- Java 21，Maven 3.9 或更高版本；后端使用 Spring Boot 3.4.5、SQLite JDBC 和 Apache Commons CSV，具体版本见 `backend/pom.xml`。
- Node.js 20.19+ 或 22.12+，npm；前端使用 React 18、TypeScript 和 Vite，版本及依赖锁见 `frontend/package.json`、`package-lock.json`。
- 运行浏览器端集成测试需要 Chrome，或通过 Playwright 安装 Chromium。
- 本次实际验证环境：macOS Apple Silicon、Java 21.0.12.1、Maven 3.10.0、Node.js 24.20.0、npm 11.19.0、Google Chrome。

首次构建需能访问 Maven Central 和 npm registry 获取依赖。不需要单独安装 SQLite 服务；应用首次启动时自动建表。

## 启动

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

选择 UTF-8 CSV 文件后点击“上传并校验”。文件需包含区分大小写的 `name`、`email`、`department` 表头；`samples/sample.csv` 为题目样例。页面可按全部、合格、不合格筛选；两个下载按钮分别导出带表头的 `valid.csv` 和 `invalid.csv`。历史列表可以打开详情，重启服务后仍可查询和下载。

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

## 实际验证结果

2026-12-30 本机执行：

- `mvn verify`：15 项测试通过，0 失败、0 错误；包括 CSV 规则、REST 接口、失败回滚和临时 SQLite。
- `npm run build`：TypeScript 检查和 Vite 生产构建通过。
- `npm run e2e`：3 项真实浏览器测试通过，包括样例上传、筛选、两类 CSV 下载、刷新、重启后查询和再次下载；也验证缺列、仅表头与超大文件。
- 从本地 Git 仓库全新克隆后，重新执行 `mvn verify`、`npm ci`、`npm run build` 和 `npm run e2e`，均通过。
- 页面交互检查：在本地浏览器选择 `sample.csv`，确认统计为 6 / 3 / 3、第 3/4/5 条错误和第 6 条带逗号姓名；点击不合格筛选和两个下载按钮，刷新后重新打开历史详情。服务重启后的恢复和下载由上述自动化端到端测试验证。

## 实现约定和已知边界

- 必需表头先去除首尾空白、区分大小写；重复必需表头或数据列数与表头不一致时，整份文件失败且不产生成功历史。额外列会被忽略。
- 跳过记录之间的空白物理行；引号内的空白行保留。文件首个物理行为表头，不跳过表头前的空行。字段清理将 Java 的 `Character.isWhitespace` 或 `Character.isSpaceChar` 认定的空白从两端去除。
- 去重只比较此前合格记录，使用 Java `String.equalsIgnoreCase`；输出保留清理后的邮箱大小写。
- 导出 UTF-8 BOM CSV。合格表头为 `name,email,department`；不合格表头为 `record_no,name,email,department,error_reasons`，多条错误使用中文分号分隔。内容包含逗号、引号或换行时由 CSV 写出器转义。
- 为满足本地单用户作业，未提供登录、权限、多用户隔离、云部署或分页。请求超时时结果可能已经提交，页面会提示先检查历史记录。
- 自动化测试覆盖需求列举的主要场景，不代表穷尽所有可能的 CSV 输入。系统内的历史没有删除界面，需人工管理 SQLite 文件。

## REST API

| 方法 | 路径 | 用途 |
| --- | --- | --- |
| POST | `/api/uploads` | `multipart/form-data` 的 `file` 上传，成功返回 201 和统计及明细 |
| GET | `/api/uploads` | 按上传时间倒序列出历史 |
| GET | `/api/uploads/{id}` | 查询一次上传的统计与明细 |
| GET | `/api/uploads/{id}/valid.csv` | 下载合格记录 |
| GET | `/api/uploads/{id}/invalid.csv` | 下载不合格记录 |

错误返回 JSON：`{"error":{"code":"...","message":"...","details":{}}}`。详细字段和规则见 `docs/技术设计文档.md`。

## 提交说明

实际编码、联调和验证约 14 分钟（依据本次工作时间估算，不含需求设计阶段）。功能及测试结果如上；尚未创建或推送远程仓库，提交前需要由仓库所有者创建远程仓库、配置访问权限并推送。AI 使用记录见 [AI_USAGE.md](AI_USAGE.md)。
