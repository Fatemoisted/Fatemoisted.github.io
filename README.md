# Zijie Qiu — Personal Homepage

零依赖静态个人主页（Nature Will 美学体系 + Demo 橱窗 + Markdown 博客），通过 GitHub Actions 自动部署到 `https://fatemoisted.github.io/`。

## 本地构建与预览

```bash
node build.mjs
python3 -m http.server 4321 --bind 127.0.0.1 --directory dist
```

浏览器访问 `http://127.0.0.1:4321/`。

## 日常内容维护

- **个人简介 / 头像 / 标语 / 外链**：编辑 `content/profile.json`
- **Highlights Demo 橱窗**：编辑 `content/highlights.json`
- **机构经历与 Logo**：编辑 `content/experience.json`（图标位于 `assets/logos/`）
- **论文列表**：编辑 `content/publications.json`
- **近期动态**：编辑 `content/news.json`
- **更新 CV**：在 `../cv/` 编译新版 `resume-en.pdf` 后复制到 `assets/cv.pdf`
- **写新博客**：在 `content/posts/` 新建 `.md` 文件（带 frontmatter：`title` / `slug` / `date` / `tags` / `summary`），支持中英文混排、代码块与 LaTeX 公式（`$...$` / `$$...$$`），运行 `node build.mjs` 即可生成完整文章页、归档页与 `rss.xml`。

## 发布上线

在本地确认预览无误后，运行：

```bash
./publish.sh "Update content"
```

脚本会自动先本地构建校验，再将本目录推送到 `Fatemoisted/Fatemoisted.github.io` 的 `main` 分支，由 `.github/workflows/deploy.yml` 自动构建发布到 `https://fatemoisted.github.io/`。
