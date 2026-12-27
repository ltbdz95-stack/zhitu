# 知图 · 第三方数据说明（NOTICE）

本仓库（知图 · 中小学知识图谱学习台）的**代码**以 MIT 许可发布（见 `LICENSE`）。

应用运行所需的**数据集**来自第三方仓库，按原许可使用，本仓库不复制数据文件：

| 项目 | 内容 |
| --- | --- |
| 数据集 | cn-math-taxonomy —— 中小学 13 学科知识图谱数据集 |
| 作者 | 肖杨（原仓库作者） |
| 来源 | https://github.com/ltbdz95-stack/cn-math-taxonomy （fork 自 https://github.com/xiaoyang111222/cn-math-taxonomy ） |
| 许可 | Creative Commons Attribution-NonCommercial 4.0 International（CC BY-NC 4.0） |
| 运行所需文件 | `data/topics.json`、`data/dependencies.json`、`data/questions.json`、`data/cn-curriculum-standards.json`，由 `scripts/fetch-data.sh` 或 GitHub Actions 在构建时从上述仓库 `main` 分支的 `data/` 目录获取 |
| 数据快照 | 2026-12-27：4,422 个知识点、7,077 条先修关系（hard 3,811 / soft 3,266）、17,856 道题、1,158 条课标条目、13 个学科 |
| 是否修改数据 | 未改动任何原始数据文件；应用在读取时做了索引、分组与展示层整理 |

## 使用限制

- **仅限个人学习、家庭辅导、教学与研究等非商业用途**，使用时须保留署名（应用「我的」页页脚与 README 均已署名）。
- **商业使用**（付费课程、付费 App、机构收费服务等）需另行取得数据集作者授权（见原仓库 README 的联系方式）。
- 数据集 README 明确提示：知识点拆分粒度、掌握标准、诊断题答案、尤其先修关系（hard / soft）均需一线教师审核后才能用于教学、诊断或学习路径推荐；高中题与英语题未做盲解；部分教材目录与课标条文为公开转述而非逐字原文。本应用据此在界面中保留了「仅供学习参考」的提示。
