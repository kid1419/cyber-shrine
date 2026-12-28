# 赛博电子神龛 (Cyber Shrine) v1.0.1

> 一款面向 **Windows 11/10 + Wallpaper Engine** 的桌面仪式感互动神龛：一键隐去桌面图标、任务栏与其他窗口（**完整保留动态壁纸层**），在 WebGL2 流体烟雾与圣光中请出皮克斯 3D 风格神像，支持**每尊神像独立烧香计时**、**3D 物理掷筊问事**、**牌匾与神像一对一绑定**、**自定义上传神像**与**GitHub 一键线上更新**。

- **当前正式版本**：`v1.0.1`
- **GitHub 仓库**：https://github.com/kid1419/cyber-shrine
- **版本发布页**：https://github.com/kid1419/cyber-shrine/releases

---

## 核心功能

- **Wallpaper Engine 友好清场**：独立 `.NET 6` Win32 桥接器（`DesktopBridge.exe`），仅隐藏 `SysListView32` 图标、任务栏与其他窗口，不触碰 `Progman/WorkerW`，退出或异常崩溃自动守护恢复。
- **皮克斯 3D 视觉与 6 平面视差**：
  - 1:1 原生分辨率渲染（`--shrine-h` 适配 `1920×1080` / `3440×1440` / `4K`）。
  - 6 面体实木神龛门（朱砂栗木漆面、双面木纹、仿古铜合页与门锁插销板）。
  - 贴屏巨幅前景青铜香炉（`1200×948`）+ 远置右侧独立香筒与月牙木筊道具。
  - WebGL2 Navier-Stokes 透明流体香烟（`fluid.js`）、360° 圣光与体积火焰粒子（`vfx.js`）。
- **内置 7 尊神像 + 自定义上传**：财神、妈祖、马云、贝索斯、梁文锋（蓝西装托蓝鲸）、GPT（翡翠盘长结）、Claude（暖光大儒与咖啡杯）。
  - 每尊神像与**牌匾文字**一对一绑定（支持在「请神切换」抽屉实时修改与恢复默认，5–8 字自动缩字号居中）。
  - 上传自定义神像时可同时设定**神像名称**、**绑定牌匾**与 **4 套灵光氛围色**，并支持删除。
- **每尊神像独立烧香计时与抽屉状态灯**：持久化记录各神像独立的点香时间戳与时长（1 分钟测试档～24 小时），关闭重开或切换神像后各自按真实时间变短并掉灰；「请神切换」抽屉卡片右上角以琥珀微光/香灰圆点区分燃烧中与已燃尽状态。
- **3D 物理掷筊（圣杯 / 笑杯 / 阴杯）**：多段弹跳物理、程序化硬木“哒-哒哒”碰撞音效、心愿输入框、连续圣杯计次与近期记录徽章。
- **程序化 Web Audio 音效**：雾气风铃、开/关门木响与钟磬、点香火花、插香钵音、掷筊木音。
- **版本管理与线上更新**：设置面板与系统托盘内置 `v1.0.1` 标识与「检查更新」；便携版 EXE 点击更新直接打开最新版下载页，源码运行模式支持一键 `git pull --ff-only` 拉取更新并自动重启。

---

## 快速启动

### 方式一：下载便携版 EXE（推荐）

前往 [GitHub Releases](https://github.com/kid1419/cyber-shrine/releases/latest) 下载 `CyberShrine-1.0.1-Portable.exe`，双击即可直接运行（已内置自包含 `.NET 6` 桌面桥接器，**无需安装 Node.js 或 .NET SDK**）。

### 方式二：源码运行

1. 环境要求：**Windows 10/11**、**.NET 6 SDK**（首次编译桌面桥接器时需要）、**Node.js 18+**、**Git**（用于一键线上更新）。
2. 双击根目录 [`启动赛博神龛.bat`](启动赛博神龛.bat) 启动（缺失依赖时会自动构建 `DesktopBridge.exe` 并安装 Electron）。
3. 如遇极端异常导致桌面图标或任务栏未显示，双击 [`紧急恢复桌面.bat`](紧急恢复桌面.bat) 即可一键强制恢复。

### 本地打包便携版 EXE

```bash
npm run build:exe
```

### 常用快捷键

| 操作 | 快捷键 / 入口 |
| --- | --- |
| 开启 / 关闭神龛 | 左键点击系统托盘图标，或 `Ctrl + Alt + S` |
| 退出当前弹窗 / 恢复桌面 | `Esc` |
| 掷筊弹窗内快速掷出 | `Space` / `Enter` 或直接点击木筊盘 |
| 刷新页面 / 检查更新 | 右键系统托盘菜单 |

---

## 目录结构

```text
├── assets/
│   ├── deities/            # 7 尊皮克斯 3D 神像透明底精灵（1024×1024）
│   ├── scene/              # 背景轮、神龛框、正反门扇、香炉前后层、香筒、layout.json
│   └── tray-icon.*         # 系统托盘图标
├── desktop-bridge/         # .NET 6 Win32 桌面图标/任务栏/窗口安全隐藏与守护进程
├── scripts/                # 素材处理脚本与单元测试（test_*.js）
├── src/
│   ├── main.js             # Electron 主进程、托盘、IPC 与状态持久化
│   ├── preload.js          # 安全 IPC 桥接
│   ├── updater.js          # GitHub Releases 版本检查与线上更新器
│   └── renderer/           # 渲染层（index.html / styles.css / lucian-ui.* / fluid / vfx / incense / jiaobei / audio / app）
├── 启动赛博神龛.bat
└── 紧急恢复桌面.bat
```

运行单元测试：

```bash
npm run test-logic
```

---

## 致谢与许可

- UI 交互控件移植自 **[Lucian UX/UI Prompt](https://lucianlabs.dev/uxui-prompt/)**（`#001`、`#009`、`#013`、`#017`、`#039`，MIT License © 2026 Seokwoooo）。
- 流体烟雾与火焰效果灵感参考 `PavelDoGreat/WebGL-Fluid-Simulation` 与 `neungkl/fire-simulation`。
- 掷筊规则与交互体验参考 `piliapp.com/random/blocks/`。
