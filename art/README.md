# 潮境美术源文件

八幅区域沙盘、十个设备插图与一幅经营区地形图均由本项目代码生成。仓库已包含压缩后的成品，普通开发、部署和单文件运行无需安装美术工具。

## 重新出图

使用 Blender 4.3、ImageMagick 的 `convert`、Node 24 和支持 C++17 的 g++。从仓库根目录运行以下命令。

```sh
art/render.sh 2.5 16
art/render.sh 2 20 portraits
art/pack.sh
art/variants.sh
art/atlas.sh
art/cards.sh
```

- `harbor.py` 构造坝体、厂房、输电塔、风电场、港机、道路、住宅和地形网格。云港以外的七个区域通过 `variants.sh` 分别生成，包含峡谷、风场、都市圈、工业带、海峡、雪原和双库，另有光热和光伏设备插图。参数一控制分辨率，参数二控制每像素采样数，`THREADS` 控制渲染线程。不同版本与采样数会导致少量像素差异。
- `atlas.cpp` 按八个虚构区域的枢纽坐标生成起伏地形、海岸线、区域分界和夜景灯光。该图不对应真实地理边界。灯光和交通为环境装饰，不能作为用户供电状态的依据。
- `data/layout.json` 与 `data/region-layouts.json` 中的区域电网锚点、`data/areas.json` 中的跨区锚点与 `web/src/scene.json` 和 `web/src/scenes/*.json` 中的风轮、蒸汽和车辆路径共用画幅坐标。参考范围是 1200 × 720，四周预留水平 180、垂直 160 单位用于平移。所有电气连线、箭头、失供及未知遮罩均由前端根据会话观测绘制。
- `art/cards.sh` 从九张主图生成独立 576 × 384 预览，供应急挑战和在线等待高清图时使用。主图不缩放。`npm run build:vercel` 逐个校验 Vite 输出和源 WebP 的二进制一致性。
- `art/renders` 仅存中间产物。更新 `web/src/art` 后运行 `npm run build` 将资源重新内联到 `release/index.html`。

## 公测封面与区域电网卡片

[封面](cover.html)使用云港地形和 `data/layout.json` 中的设备坐标绘制湾枢线跳闸的场景插画。[八区图卡](provinces.html)按 `data/portfolio.json` 读取区域名称和独立模型母线数。两者供中英文 README 排版使用。正文中的界面图、振荡动图和录屏取自在浏览器中运行的试玩版。

安装 Chromium、Noto Sans CJK SC 和 ImageMagick 后，从仓库根目录执行下列命令。可通过 `CHROMIUM` 指定浏览器路径，默认使用 `/usr/bin/chromium`。渲染只读取本地资源。

```sh
npm ci
uv sync --frozen
.venv/bin/python art/press.py
.venv/bin/python art/anlan.py
mkdir -p docs/images/regions
cp art/renders/press/cover-*.webp docs/images/
for file in art/renders/press/{harbor,valley,plains,metro,works,isles,ridge,flex}-*.png; do
  name=$(basename "$file" .png)
  convert "$file" -quality 89 "docs/images/regions/$name.webp"
done
```

## 中英文实机图和振荡录屏

从仓库根目录运行，使用本地 Vercel 构建、Playwright 和 Chromium。录屏另需 FFmpeg。截图在同一局中通过语言按钮依次抓取，英文文件名带 `-en`。A/B 图的时刻固定为跳闸后推演第 14 秒。16 秒无声录屏依次显示总调度席和雪原的传播实验，逐帧定位到 50 Hz 采样记录，每帧前进两个采样点。

```sh
npm run build:vercel
npm run preview:vercel -- --host 127.0.0.1 --port 4173 --strictPort
# 另开终端
.venv/bin/python art/capture.py http://127.0.0.1:4173/
.venv/bin/python art/capture.py http://127.0.0.1:4173/ --clip
PRESS_SHOTS=1 SHOTS=var/press-results .venv/bin/python scripts/outcome_test.py http://127.0.0.1:4173/
cp var/press-results/*.webp docs/images/
```

用 `--only plans stages` 只更新指定图片，`--only balance boundary transfer` 重现安澜跳闸前后与边界说明，用 `--out var/proof` 输出审阅稿。所有浏览器配置均为临时配置。

[安澜功率图解](anlan.py)调用试玩引擎复算「铁水未冷」局号 20261224。两种语言共用[同一份版式](anlan.html)，生成[中文单页](../docs/Anlan-zh-CN.pdf)和[英文单页](../docs/Anlan-en.pdf)。若负荷、出力、网损或联络交换发生变化，先核对[回归算例](../tests/incidents.test.ts)和讲解中的数字，再出图。此命令只创建文档和本地打样，不读取玩家存档。
