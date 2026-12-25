# 潮境美术源文件

四幅省调沙盘、八个设备插图与一幅国调地形图均由本项目代码生成。仓库已包含压缩后的成品，普通开发、部署和单文件运行无需安装美术工具。

## 重新出图

使用 Blender 4.3、ImageMagick 的 `convert`、Node 24 和支持 C++17 的 g++。从仓库根目录运行以下命令。

```sh
art/render.sh 2.5 16
art/render.sh 2 20 portraits
art/pack.sh
art/variants.sh
art/atlas.sh
```

- `harbor.py` 构造坝体、厂房、输电塔、风电场、港机、道路、住宅和地形网格。三个可选地貌为雪谷、风电基地和都市圈。参数一控制分辨率，参数二控制每像素采样数，`THREADS` 控制渲染线程。不同版本与采样数会导致少量像素差异。
- `atlas.cpp` 按八个虚构省区的枢纽坐标生成起伏地形、海岸线、行政分界和夜景灯光。该图不对应真实地理边界。灯光和交通为环境装饰，不能作为用户供电状态的依据。
- `data/layout.json` 中的省调锚点、`data/areas.json` 中的跨区锚点与 `web/src/scene.json` 中的风轮、蒸汽和车辆路径共用画幅坐标。参考范围是 1200 × 720，四周预留水平 180、垂直 160 单位用于平移。所有电气连线、箭头、失供及未知遮罩均由前端根据会话观测绘制。
- `art/renders` 仅存中间产物。更新 `web/src/art` 后运行 `npm run build` 将资源重新内联到 `release/index.html`。
