# 知图 · 中小学知识图谱学习台

「知图」是给家庭用的自托管学习台：把 [cn-math-taxonomy](https://github.com/ltbdz95-stack/cn-math-taxonomy) 的 13 个学科知识图谱装进一个 Docker 容器，浏览器打开就能用——电脑、手机、电视（遥控器）都可以。

- 镜像：`ghcr.io/ltbdz95-stack/zhitu:latest`（linux/amd64 + linux/arm64）
- 部署文件：[`deploy/docker-compose.yml`](./deploy/docker-compose.yml)（NAS / 任意 Docker 主机）
- 数据：13 个学科 · 4,422 个知识点 · 7,077 条先修关系 · 17,856 道题 · 1,158 条课标条目

> 第一次用？NAS（极空间 / 绿联）的逐步操作见 [cn-math-taxonomy/deploy/README.md](https://github.com/ltbdz95-stack/cn-math-taxonomy/tree/main/deploy)。

## 功能

- **学科浏览**：按册次（一上、七上、高一、选必一……）→ 章 → 知识点；每个知识点有讲解、掌握标准、先修 / 后续关系图、对应课标原文。
- **先诊断后学习**：目标知识点先做题，答错就沿先修边回溯补基础（hard 优先、低年级优先，最多 3 个直接先修），补完回头复测，最多 20 题；报告里给出根因点和下一步建议。
- **练习与错题**：整册随机练、单点专项练；答错自动进错题本，复习订正后自动移除。
- **自主组卷**：学科页「随机练习本册」旁点「自主组卷」，勾选本册知识点（可切换册次跨册选题），为每个知识点分别设定题量（1–20 题）和题型（选择题 / 填空题 / 简答题 / 开放题，可多选，不选即不限题型）；一张卷最多 60 题、40 个知识点。顶部汇总条实时显示已选知识点与总题数；答错的题同样进错题本，结果页可「再组一张」或「重新组卷」，首页「继续上次」会沿用上次的组卷设置。
- **导出 A4 试卷（PDF）**：组卷答题页与结果页都有「导出 PDF」入口，进入 A4 纸张预览：卷头含学科、命题范围、姓名 / 班级 / 用时 / 得分栏，题目按选择题、填空题、简答题、开放题分栏（选择题带选项与图形，填空 / 简答 / 开放题留有作答横线），参考答案与解析自动另起一页。点「打印 / 导出 PDF」后在浏览器打印窗口把目标打印机选为「另存为 PDF」、纸张 A4，即可保存为 PDF 或直接打印。纯前端 `@page A4` 排版，不依赖任何第三方库。
- **多档案**：一台设备给多个孩子分别记录进度、错题、连续打卡天数。
- **电视模式**：地址加 `?tv=1` 或点顶栏「大屏模式」；方向键移焦点、确定键点按、返回键回上一页；数值题有屏上数字键盘。

## 部署

### 1. NAS / Docker 主机（拉现成镜像）

把 [`deploy/docker-compose.yml`](./deploy/docker-compose.yml) 粘贴到极空间、绿联、群晖等 NAS 的 Docker Compose 项目里，或者：

```bash
docker compose -f deploy/docker-compose.yml up -d
```

访问 `http://<主机IP>:8080`；电视访问 `http://<主机IP>:8080/?tv=1`。

### 2. 从源码构建（有 Docker 的电脑或服务器）

```bash
bash scripts/fetch-data.sh      # 从 cn-math-taxonomy 拉取运行所需的 4 个 JSON 到 data/
docker compose up -d --build    # 或者：docker build -t zhitu-local . && docker run -d -p 8080:8080 -v zhitu-state:/app/state zhitu-local
```

### 3. 直接跑（Node.js 18+，无需 npm install）

```bash
bash scripts/fetch-data.sh
node server/index.js            # http://localhost:8080
```

## 镜像自动构建

[`.github/workflows/docker-image.yml`](./.github/workflows/docker-image.yml) 负责构建并推送 `ghcr.io/ltbdz95-stack/zhitu:latest`（amd64 + arm64），触发时机：

- 推送到 `main` 且改动涉及 `server/`、`public/`、`scripts/`、`Dockerfile`、`package.json`；
- 每周一凌晨定时重建（跟随 cn-math-taxonomy 数据集更新）；
- 在 Actions 页手动点「Run workflow」。

构建前会先跑一遍 89 项端到端冒烟测试（`scripts/smoke-test.js`）。镜像发布后会尝试把 GHCR 包设为公开；如果仍是私有，到 [包设置](https://github.com/users/ltbdz95-stack/packages/container/zhitu/settings) 把 Visibility 改成 Public（否则 NAS 匿名拉取会报 denied）。

## 环境变量

| 变量 | 默认值 | 说明 |
| --- | --- | --- |
| `PORT` | `8080` | 监听端口 |
| `HOST` | `0.0.0.0` | 监听地址 |
| `ZHITU_STATE` | `./state`（镜像内 `/app/state`） | 学习档案 `state.json` 所在目录，建议挂数据卷 |
| `ZHITU_DATA` | `./data` | 数据集 JSON 所在目录 |

## 电视使用（遥控器）

1. 电视和 NAS 在同一局域网；电视浏览器打开 `http://<NAS的IP>:8080/?tv=1`。
2. 遥控器方向键在可点元素间移动（绿色描边是当前焦点），「确定 / OK」触发点按，「返回」回上一页。
3. 输入数值时默认焦点在输入框，按 ↓ 进入屏上数字键盘。

## 目录结构

```
server/            零依赖 Node.js 服务端：store 数据索引 / quiz 判题 / profiles 档案 / session 诊断引擎 / index 路由
public/            单页前端：index.html、app.css、js/{core,views,study,app}.js
scripts/           fetch-data.sh 拉取数据集；smoke-test.js 端到端测试
deploy/            NAS 用 docker-compose.yml（拉 GHCR 镜像）
Dockerfile         单阶段镜像（node:22-alpine、非 root 用户、内置健康检查）
docker-compose.yml 本机构建用 compose
```

## HTTP API（简表）

| 方法与路径 | 说明 |
| --- | --- |
| `GET /api/health` | 健康检查 |
| `GET /api/meta` | 学科、统计与数据源信息 |
| `GET /api/subjects/:code` | 学科册次、章节、知识点列表 |
| `GET /api/topics/:id` | 知识点详情（讲解、先修 / 后续、课标） |
| `GET /api/search?q=&subject=` | 搜索知识点 |
| `GET/POST /api/profiles`、`PUT/DELETE /api/profiles/:id` | 学习档案 |
| `GET /api/profiles/:id/summary`、`/progress`、`/wrongbook` | 汇总、进度、错题本 |
| `POST /api/sessions`、`POST /api/sessions/:id/answer` | 诊断 / 练习 / 自主组卷 / 复习；组卷请求体：`{ mode: "paper", items: [{ topicId, count, types? }] }` |
| `GET /api/sessions/:id/paper` | 导出自主组卷试卷数据（题干、选项、图形、答案、解析），供 A4 模板打印为 PDF |

## 数据与许可

- 本仓库代码：[MIT](./LICENSE)。
- 数据集：`cn-math-taxonomy`（作者 肖杨），[CC BY-NC 4.0](https://creativecommons.org/licenses/by-nc/4.0/)，**仅限非商业使用**。数据由 `scripts/fetch-data.sh` 或 CI 从 [ltbdz95-stack/cn-math-taxonomy](https://github.com/ltbdz95-stack/cn-math-taxonomy) 获取，本仓库不复制数据文件；详见 [NOTICE.md](./NOTICE.md)。
- 题目与先修关系由 AI 生成、未经教师审核，给孩子用之前建议先翻一遍；界面与文档中均保留「仅供学习参考」的提示。
