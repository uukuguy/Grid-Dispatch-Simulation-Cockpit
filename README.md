# 潮境 · 电网调度模拟驾驶舱

合成教学模型，用于准静态交流潮流演练。无生产控制接口。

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
