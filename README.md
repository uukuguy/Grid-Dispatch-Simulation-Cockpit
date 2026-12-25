# 潮境 · 电网调度模拟驾驶舱

**单文件版**　下载 [release/index.html](release/index.html)，保存到本地后用现代桌面浏览器打开。页面内含沙盘、字体、仿真内核和演练数据。GitHub 预览显示源码，请用 Download raw file 下载。无需运行服务器。单文件仅用于本地练习。

**服务端版**　使用 Node 24，在仓库根目录运行 `npm ci`、`npm run build`、`npm start`，浏览器访问本机 3000 端口。支持会话保存、教员编排与考试隔离。运行测试使用 `npm test`。

按空格运行，点选设备查看潮流与状态。进入「演练中心」切换六种合成电网和八项任务。支持暂停、单步、预演、操作票、机组有功调节、简化 AGC、跨省直流计划、报告与分支复盘。

合成教学模型，用于准静态交流潮流演练。无生产控制接口。国调大网的运行边界仍在校核中。
## 独立校核

Node 24、Python 3.12 与 uv。在仓库根目录执行下列命令。

```bash
npm ci
uv sync
npm run check
uv run python scripts/check_reference.py lab
uv run python scripts/check_reference.py harbor
uv run python scripts/check_reference.py union
```

校核脚本独立构建 pandapower 模型，对比初态、单端断开、线路退出、母联断开与出力调整。合成参数与限制见 [资源盘点](ASSUMPTIONS.md)。
