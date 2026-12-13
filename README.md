# 拼多多视频下载器

个人维护的 Windows 本地工具：粘贴拼多多商品或评价链接，批量提取页面中的 MP4 视频并保存到本机。提供中文可视化界面，使用专用 Edge 配置复用登录状态。

作者：[2932543558](https://github.com/2932543558) · [下载最新版](https://github.com/2932543558/pdd-video-downloader/releases/latest) · [反馈问题](https://github.com/2932543558/pdd-video-downloader/issues)

## 功能

- 每行粘贴一个链接，按队列逐条下载。
- 支持评价详情链接、`goods.html?ps=...` 商品分享链接，以及带 `from=` 参数的登录跳转链接。
- 自动保存到 `%USERPROFILE%\Downloads`，无需安装迅雷。
- 首次登录后复用专用 Edge 的登录状态，平台要求重新验证时再登录。
- 缺少可用 Node.js 时自动下载官方便携版，后续优先复用本地运行时。
- 下载完成后保持运行，点击红色“⏻ 退出工具”关闭后台与工具专用 Edge。

网页结构可能变化；仅能提取当前页面内嵌数据中能够识别到的 MP4，不保证所有商品、评价或直播都能下载。

## 环境要求

- Windows 10/11，安装 Microsoft Edge。
- Windows PowerShell 5.1 或更高版本。
- `curl.exe` 可用（Windows 通常自带），可在 CMD 执行 `curl.exe --version` 检查。
- Node.js 22+，推荐受支持的 LTS 版本。没有时启动脚本会自动下载到工具目录下的 `.runtime`，无需管理员权限，也不修改系统 PATH。
- 首次自动下载 Node.js 需要能够访问 [nodejs.org](https://nodejs.org/)。视频下载需要能够正常访问拼多多及其视频地址。

## 快速开始

1. 打开 [Releases](https://github.com/2932543558/pdd-video-downloader/releases/latest)，下载附件 `pdd-video-downloader-distribution-*.zip`。
2. **完整解压到固定、可写的文件夹**，例如 `D:\Tools\pdd-video-downloader`。不要在 ZIP 内直接双击启动，也不要放在临时目录。
3. 双击解压后的 `run.bat`。首次可能需要等待 Node.js 下载。
4. 点击界面的“登录拼多多”，在新打开的专用 Edge 标签页完成登录，再回到工具界面。
5. 每行粘贴一个商品或评价链接，点击“开始下载”。后续读取和保存自动进行，队列会显示成功路径或失败原因。
6. 在 `%USERPROFILE%\Downloads` 查看文件。需要退出时点击右上角红色“⏻ 退出工具”。只关闭网页标签页可能仍保留后台服务。

示例链接（将占位内容替换为自己的链接）：

```text
https://mobile.yangkeduo.com/mall_quality_assurance.html?review_id=你的评价ID
https://mobile.yangkeduo.com/goods.html?ps=你的分享参数
```

视频通常命名为 `pinduoduo-review-评价ID.mp4`；没有评价 ID 时使用时间戳。同一评价重复下载会覆盖同名文件。每个链接提取一个匹配到的视频，不是批量抓取商品的全部评价。

## 登录与本地数据

`.edge-profile` 是工具专用 Edge 的浏览器配置目录，**包含 Cookie、登录状态及浏览器缓存**。工具通过本机 Edge 访问页面，不另行收集或上传账号密码；登录状态仍由 Edge 保存在本机。

不要将 `.edge-profile` 发给别人或上传 GitHub。本仓库的 `.gitignore` 和分发打包白名单已排除此目录。登录状态无法保证永久有效，平台风控、退出登录或改密都可能要求重新登录。

`.runtime` 保存自动下载的便携 Node.js。保留这两个目录可避免不必要的重新登录和下载。升级时先退出工具，用新版文件覆盖原工具文件，保留自己的 `.edge-profile` 与 `.runtime`。

工具在本机使用 `127.0.0.1:8765` 提供界面，使用 Edge 的 `9223` 调试端口读取专用窗口；不修改系统代理、DNS 或普通 Edge 配置。运行中会占用 Node/Edge 的内存和网络资源，点击“退出工具”可释放后台服务与专用 Edge 资源。请在可信任的本机环境运行。

## 常见问题

### 每次启动都提示下载 Node.js

请先使用本仓库最新版本。旧脚本每次都查询官网最新版本，并且会提前显示下载提示；出现提示不一定真的重新下载了压缩包。

新版会先检查系统 Node.js 22+，再复用 `.runtime` 中符合要求的版本。若仍重复下载，检查是否在 ZIP 中运行、每次解压到了不同位置、清理软件删除了 `.runtime`，或安全软件隔离了 `node.exe`。关机本身不会删除运行时。从旧版 Node.js 18/20 升级到本版本时，会下载一次新的运行时，因为工具需要 Node.js 22 的内置 WebSocket。

### 无法连接 Node.js 官网

自动下载无法完成时，可从 [Node.js 官网](https://nodejs.org/) 手动安装 Node.js 22+，重新打开工具；也可在能访问官网的电脑下载适用于目标电脑的 Windows 便携 ZIP，完整解压到工具的 `.runtime` 子目录，确保其中存在 `node.exe`。不要关闭防火墙或全局修改代理来运行本工具。

### 没有找到视频，或需要重新登录

点击“登录拼多多”检查当前账号是否有效，确认该链接确实包含视频，再重试。每条任务最多等待约两分钟读取视频地址。页面改版、无访问权限或验证码也可能导致失败，验证步骤需要本人完成。

### 页面打不开或端口冲突

先退出已打开的本工具实例，再重新启动。工具使用固定的 `8765` 和 `9223` 端口，目前仅支持单实例。报错时保留启动窗口的错误信息，提交 Issue 前遮盖个人路径、账号、Cookie 和分享标识等私人信息。

### 如何清除登录状态

先点击“退出工具”，再在工具目录打开 PowerShell 执行下面的命令。它会删除本工具的专用浏览器配置并重新启动，需要重新登录：

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\run.ps1 -ResetProfile
```

## 命令行与开发

运行并加入一个链接：

```cmd
run.bat "https://mobile.yangkeduo.com/mall_quality_assurance.html?review_id=你的评价ID"
```

克隆源码后也可以直接运行，没有 npm 依赖，无需执行 `npm install`：

```powershell
git clone https://github.com/2932543558/pdd-video-downloader.git
cd pdd-video-downloader
.\run.bat
```

主要文件：

| 文件 | 作用 |
| --- | --- |
| `run.bat` / `run.ps1` | Windows 启动入口、专用 Edge 及后台进程管理 |
| `ensure-node.ps1` | 检测、复用或下载 Node.js |
| `gui-server.js` | 本地 HTTP 服务、任务队列、Edge 调试通信与下载 |
| `gui.html` / `gui.css` / `gui.js` | 可视化界面 |
| `package.ps1` | 根据白名单生成分发 ZIP，排除登录数据 |

生成分发包：

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\package.ps1
```

ZIP 生成在工具目录的上一级。分发包包含源码、说明和许可证，不包含 Node.js、登录状态或已下载视频。

运行本地检查（不登录拼多多、不实际下载视频）：

```powershell
node --check gui-server.js
node --check gui.js
node --test tests/smoke.test.js
```

GitHub Actions 在 Windows 的 Node.js 22/24 环境检查脚本、接口、队列失败恢复和分发包内容。

## 许可

本项目由个人维护，与拼多多官方无关联，使用 [MIT License](LICENSE)。仅下载自己拥有权利或已获授权的视频，遵守平台规则。软件许可证不授予视频内容的版权，也不提供绕过登录、验证码或 DRM 的功能。
