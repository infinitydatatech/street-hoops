# STREET HOOPS 街头投篮

3D 篮球投篮游戏：https://infinitydatatech.github.io/street-hoops/

- 仓库根目录的 `index.html`、`assets/`、`player.json` 是构建结果，GitHub Pages 直接读取，请勿手改。
- 源码在 `app/`：Three.js（渲染）、Rapier（物理）、React（界面）、TypeScript、Web Audio（声音）。

```
cd app
npm install
npm run dev      # 本地开发
npm run build    # 类型检查并构建到仓库根目录
npx tsx tools/phys.test.mts   # 物理命中统计
```

目录：`src/game/physics.ts` 刚体与空气动力，`net.ts` 篮网，`player.ts` 球员骨骼与 IK，`arena.ts` 球馆与观众，`hoop.ts` 篮架，`post.ts` 后期，`audio.ts` 声音，`Game.ts` 主循环，`src/ui` 界面。

人体模型由 `tools/build_humans.py` 从 MakeHuman 基础网格（CC0）生成。
