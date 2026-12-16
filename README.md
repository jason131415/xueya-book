<div align="center">

# 血压小本（xueya-book）

### 给爸妈的极简拍照记血压工具：一拍识数、语音播报、一键发微信给子女

**简体中文** | [English](README.en.md)

[![CI](https://github.com/jason131415/xueya-book/actions/workflows/ci.yml/badge.svg)](https://github.com/jason131415/xueya-book/actions/workflows/ci.yml)
[![Android APK](https://github.com/jason131415/xueya-book/actions/workflows/android-release.yml/badge.svg)](https://github.com/jason131415/xueya-book/actions/workflows/android-release.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![React 19](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=000000)](package.json)
[![Capacitor 9](https://img.shields.io/badge/Capacitor-9%20Android-119EFF?logo=capacitor&logoColor=white)](capacitor.config.ts)
[![Vision LLM](https://img.shields.io/badge/Vision%20LLM-DeepSeek%20%2F%20OpenAI%20Compatible-0D9488)](src/types/bp.ts)

[核心亮点](#-核心亮点) · [实景展示](#-产品实景展示) · [5 分钟上手](#-5-分钟快速上手) · [多模型配置](#-多视觉模型配置指南) · [构建 APK](#-获取与本地构建-android-apk) · [系统架构](#-系统架构与目录结构) · [参与贡献](#-参与贡献)

<br />

<img src="docs/images/hero-showcase.png" alt="血压小本 首页仪表盘、历史趋势图与四格式导出总览" width="96%" />

</div>

---

## 为什么做「血压小本」？

家里长辈每天测血压，往往面临两个现实难题：手写纸质本容易漏记、丢本子，复诊时医生看不到趋势；市面上的健康类 App 又广告满天飞、字小难找、强制注册账号，还要长辈自己手动敲数字。

**血压小本（xueya-book）** 是一套 **100% 本地优先、零后端、无广告、适老化** 的开源血压记录工具。一套前端代码同时输出 **Android 独立 APK**（给父母手机装机日常拍照使用）与 **Web 网页端**（子女在电脑或手机浏览器导入备份、看交互趋势图）：

| 家庭记血压常见痛点 | 血压小本的解决方式 |
|---|---|
| 长辈看不清小字、打字慢，容易填反高压低压 | **居中凸起大按钮一键拍照识数** + **原生中文语音报数** + **超大号防呆键盘**（带生理范围与压差异常提醒） |
| 欧姆龙等黑底红字 LED 屏幕自带暗灰“8”底纹，普通 AI 容易把 1 / 7 / 6 / 0 错认成 8 | **自研红光聚类裁切与底纹滤除预处理**：自动定位 LED 数字区，向模型联合发送「原图 + 局部特写 + 纯净发光图」三视图，先逐位核对发光笔画再输出结果 |
| 家里断网、没配 Key，或从相册补录前几天的旧照片时时间对不上 | **双轨离线待识别队列**（断网自动暂存，连网 Toast 提醒一键补识别）+ **零依赖前端 EXIF 解析**，自动回填照片真实拍摄时间 |
| 怕长辈误点删掉 API Key，或担心全家健康数据上传云端 | **零后端纯本地 IndexedDB 存储**，不建账号不传云端；识别引擎配置隐藏在设置页底部 **连续点击 5 下版本号** 的暗门中，Key 自动脱敏不可反查 |
| 复诊医生要看周期波动，异地子女想每周掌握父母血压情况 | **四格式一键导出**：高清趋势长图 PNG（直接拉起微信发送）、A4 医院复诊 PDF、防乱码 Excel CSV、全量 JSON 备份 |

---

## 端到端家庭血压记录闭环

```mermaid
flowchart LR
    A["1. 采集方式<br/>拍照 · 相册选图 · 手动键盘"] --> B["2. 智能预处理与识数<br/>红字LED去底纹 · EXIF时间回填 · 视觉AI"]
    B --> C["3. 适老化核对<br/>指南6级评估 · 生理防呆校验 · 中文语音报数"]
    C --> D["4. 日常跟踪<br/>早中晚打卡 · 近7/30/90天走势 · 本地闹钟"]
    D --> E["5. 分享与复诊<br/>微信长图 PNG · A4 PDF · Excel CSV · JSON备份"]
```

---

## 核心亮点

- **专为血压计优化的拍照识数引擎**：自动识别黑底红字 LED 与灰底黑字 LCD 七段数码管；对红字 LED 屏幕自动执行红光像素聚类裁切与未点亮底纹剥离，大幅降低 `1 / 7 / 0 / 3 / 6 / 9` 与 `8` 混淆，自动过滤日期、时间与记忆编号，并支持 `kPa → mmHg` 自动换算。
- **双轨离线兜底 + 相册 EXIF 回填**：断网、超时或未配置 API Key 时，照片自动存入本地「待识别队列」，网络恢复后自动提醒一键补识别，也支持对照照片直接手动补录；从相册补录历史照片时自动读取 JPEG APP1 EXIF 拍摄时间。
- **严谨的适老化交互与防呆设计**：
  - 依据《中国高血压防治指南》实现 **6 级色彩分级评估**（偏低 / 理想正常 / 正常高值 / 1~3 级高血压）与 5 段色带仪表盘；
  - 生理范围硬校验（高压 50–280、低压 30–180、高压必须大于低压）+ 压差过小 / 重度偏高预警；
  - 支持 **标准模式 / 舒适大字 / 老人模式** 三档全局字号实时切换，并内置原生 Android TTS 中文语音报数。
- **早 / 中 / 晚三时段打卡与本地闹钟**：首页直观呈现每日三时段打卡进度；内置早、中、晚每日本地通知提醒与「5 秒测试通知」按钮，方便子女装机时现场验证国产安卓手机通知权限是否放行。
- **四格式导出与一键微信分享**：
  1. **高清趋势长图（PNG）**：含双折线趋势图、140/90 参考线、均值统计、超标标红与逐条明细，安卓端一键调起系统分享发微信；
  2. **医院复诊单（A4 PDF）**：标准 A4 高清中文排版与分页明细表，支持直接给医生查看或打印；
  3. **Excel 表格（CSV）**：内置 UTF-8 BOM 头，Windows Excel 双击打开不乱码；
  4. **完整数据备份（JSON）**：支持合并 / 覆盖导入，换机无损恢复，或发给子女在网页端导入查看趋势。

---

## 产品实景展示

顶部总览图展示了 **首页仪表盘（最新血压 + 5 段色带 + 早中晚打卡 + 7 天迷你走势）**、**历史趋势页（7/30/90 天切换 + KPI 汇总 + 交互折线图 + 按日明细）** 与 **四格式分享导出面板**。

下图展示了 **适老化设置页（三档字号实时预览、识别后中文语音播报试听、早中晚每日闹钟）** 与 **多格式报告导出**：

<div align="center">
  <img src="docs/images/features-settings-export.png" alt="血压小本 适老化设置与四格式导出面板" width="76%" />
</div>

---

## 5 分钟快速上手

### 环境要求
- [Node.js](https://nodejs.org/) 24+（网页端开发与 Capacitor 9 CLI 同步）
- 如需本地编译 Android APK，另需 Android Studio / JDK 21 与 Android SDK（也可直接通过本仓库 GitHub Actions 云端自动构建 APK）

### 第一步：克隆仓库并启动网页端

```bash
git clone https://github.com/jason131415/xueya-book.git
cd xueya-book
npm install
npm run dev
```

打开终端输出的地址（默认 **http://localhost:5173**）即可在浏览器预览。

### 第二步：零 Key 体验完整图表与导出

即使暂不配置视觉大模型 API Key，也可以直接体验全部核心界面与报告导出：
1. 点击底部导航栏 **「设置」** → 展开 **「数据管理与复诊信息」**；
2. 点击 **「填充 10 条示例血压记录」**；
3. 切回 **「首页」**、**「趋势」** 与 **「分享」**，立即体验趋势折线图、高清长图 PNG、A4 复诊 PDF、CSV 与 JSON 备份导出（示例数据可一键清除，不影响真实记录）。

### 第三步：子女装机配置视觉模型（防长辈误触设计）

- **首次使用**：点击首页顶部的黄色「首次配置」提示条，直接打开识别引擎配置弹窗；
- **后续修改**：进入 **「设置」** 页，滚动到最底部，**连续点击 5 下版本号（`血压小本 · v1.0.0`）** 即可呼出配置弹窗；
- 选择任意服务商预设（默认推荐 DeepSeek 官方 `deepseek-flash`），粘贴你的 API Key，点击 **「测试接口连通性」** 通过后保存。Key 仅加密遮蔽保存在本机 IndexedDB，不会上传到任何第三方后端。

---

## 多视觉模型配置指南

App 统一采用 **OpenAI 兼容接口**（`POST /chat/completions`），并在安卓原生端启用 `CapacitorHttp` 绕过跨域限制，内置 5 套国内直连预设，也支持任意自定义 OpenAI 兼容视觉模型：

| 模型服务商 | Base URL | 预设视觉模型 | 说明 |
|---|---|---|---|
| **DeepSeek 官方（默认推荐）** | `https://api.deepseek.com` | `deepseek-flash` | 国内直连，原生视觉识别速度快、成本低 |
| **阿里云百炼（通义千问）** | `https://dashscope.aliyuncs.com/compatible-mode/v1` | `qwen-vl-plus` | 国内直连，OpenAI 兼容模式 |
| **智谱开放平台** | `https://open.bigmodel.cn/api/paas/v4` | `glm-4v-flash` | 国内直连，轻量视觉模型 |
| **硅基流动（SiliconFlow）** | `https://api.siliconflow.cn/v1` | `Qwen/Qwen2.5-VL-72B-Instruct` | 国内直连，多模型聚合 |
| **火山方舟（豆包视觉）** | `https://ark.cn-beijing.volces.com/api/v3` | `doubao-1-5-vision-pro-32k-250115` | 填写已开通的视觉模型 ID 或推理接入点 ID |
| **自定义兼容接口** | 任意 OpenAI 兼容地址 | 任意支持 `image_url` 的模型 | 支持中转站或局域网自建多模态模型 |

---

## 获取与本地构建 Android APK

### 方式 A：通过 GitHub Actions 云端自动构建（无需本地装 Android Studio）

本仓库已内置 [`.github/workflows/android-release.yml`](.github/workflows/android-release.yml)：
- **手动触发**：在 GitHub 仓库的 **Actions → Android APK Build & Release** 点击 **Run workflow**，数分钟后即可在运行记录底部下载 `xueya-book-android-apk` 产物；
- **自动发版**：推送 `v*` 标签（例如 `git tag v1.0.0 && git push origin v1.0.0`）后，自动编译 APK 并创建对应的 GitHub Release 附带安装包。

### 方式 B：本地编译 Android Debug APK

```bash
# 1. 构建前端并同步到 Capacitor Android 工程
npm run cap:sync
```

在 **Windows PowerShell** 下直接编译（请按本机实际路径调整 `JAVA_HOME` 与 `ANDROID_HOME`）：

```powershell
$env:JAVA_HOME = 'C:\Program Files\Android\Android Studio\jbr'
$env:ANDROID_HOME = 'D:\Program Files\Android SDK'
cd android
.\gradlew.bat assembleDebug
```

在 **macOS / Linux** 下编译：

```bash
cd android
./gradlew assembleDebug
```

编译产物位于 `android/app/build/outputs/apk/debug/app-debug.apk`。

> **国产安卓手机装机提示**：给长辈装好 APK 后，建议在系统「设置 → 应用管理 → 血压小本」中放行 **通知权限** 与 **后台自启动 / 省电白名单**，并用 App 内的「5 秒测试通知」现场验证，确保早中晚提醒准时弹出。

---

## 系统架构与目录结构

```text
React 19 + Tailwind CSS 4 + TypeScript (Vite 6)
   ├── 本地持久化：IndexedDB (idb) —— 记录 / 离线待识别队列 / 本机设置（零后端）
   ├── 视觉识数管线：Canvas 压缩 + 红字 LED 去底纹三视图 + OpenAI 兼容 Vision API
   ├── 报告渲染引擎：Canvas 高清趋势长图 PNG / jsPDF A4 复诊单 / UTF-8 BOM CSV / JSON
   └── Capacitor 9 原生桥接 (Android APK)
         ├── @capacitor/camera                原生拍照与相册选图
         ├── @capacitor/core (CapacitorHttp)  原生 HTTP 直连模型 API
         ├── @capacitor-community/text-to-speech 中文语音播报
         ├── @capacitor/local-notifications   早中晚定时本地闹钟
         ├── @capacitor/filesystem + share    一键保存并调起微信/系统分享
         └── @capacitor/network + app         断网队列监听与返回键双击退出
```

### 目录结构

```text
xueya-book/
├── .github/workflows/          # GitHub Actions：前端 CI 与 Android APK 自动构建发版
├── android/                    # Capacitor 9 原生 Android 工程
├── docs/images/                # README 产品实景展示图
├── public/                     # 应用图标等静态资源
├── src/
│   ├── components/
│   │   ├── BigKeypad.tsx       # 适老化超大号防呆数字键盘
│   │   ├── ConfirmBpModal.tsx  # 识数结果核对、±1 微调与生理校验弹窗
│   │   ├── ShareExportSheet.tsx# 四格式导出与长图预览面板
│   │   └── TrendChartSvg.tsx   # 交互式双折线趋势图（支持点选单条数值）
│   ├── lib/
│   │   ├── bpClassifier.ts     # 《中国高血压防治指南》6 级分类、防呆校验与统计
│   │   ├── db.ts               # IndexedDB 本地存储与合并/覆盖导入
│   │   ├── exporters.ts        # 高清趋势长图 PNG、A4 PDF、CSV 与 JSON 生成器
│   │   ├── imageCompressor.ts  # 图像压缩与黑底红字 LED 屏幕去底纹算法
│   │   ├── nativeBridge.ts     # Capacitor 原生能力封装与 Web 端优雅降级
│   │   ├── photoMetadata.ts    # 零依赖 JPEG APP1 EXIF 拍摄时间解析
│   │   ├── visionApi.ts        # OpenAI 兼容视觉模型调用与 JSON 容错解析
│   │   └── *.test.ts           # Vitest 单元测试套件
│   ├── pages/
│   │   ├── HomePage.tsx        # 首页仪表盘、今日早中晚打卡与离线队列
│   │   ├── HistoryPage.tsx     # 7/30/90 天历史趋势图与按日明细
│   │   └── SettingsPage.tsx    # 三档字号、语音播报、每日闹钟与隐蔽 API 配置
│   ├── types/bp.ts             # 核心数据结构与 5 大视觉模型预设
│   └── App.tsx                 # 应用主框架、底栏导航与安卓返回键适配
├── capacitor.config.ts         # Capacitor 应用与插件配置
├── package.json                # 依赖与构建脚本
└── vite.config.ts              # Vite 与 Tailwind CSS 配置
```

---

## 本地开发与验证

```bash
# TypeScript 静态类型检查
npm run typecheck

# 运行 Vitest 单元测试（分类、校验、EXIF、视觉解析、导出）
npm test

# 生产环境构建检查
npm run build
```

---

## Roadmap

- [x] 拍照自动识数（红字 LED 去底纹三视图预处理 + 5 大国内直连视觉模型预设）
- [x] 双轨离线待识别队列 + 相册 JPEG EXIF 拍摄时间自动回填
- [x] 三档适老化字号、中文语音报数、早/中/晚本地闹钟与防误触配置暗门
- [x] 四格式导出（微信高清趋势长图 PNG / A4 医院复诊 PDF / UTF-8 CSV / JSON 备份）
- [x] GitHub Actions 前端 CI 与 Android APK 云端自动打包发布
- [ ] 支持服药打卡标记与备注快捷标签（如「服药前 / 运动后 / 静坐 5 分钟」）
- [ ] 家庭多成员档案切换（例如爸妈共用一台手机分别记录）
- [ ] 支持可选的纯本地离线端侧 OCR 兜底模式

---

## 参与贡献

欢迎提交 Issue 反馈问题、分享适配不同型号血压计的识别经验，或直接发起 Pull Request！提交前请先阅读：
- 贡献指南：[CONTRIBUTING.md](CONTRIBUTING.md)
- 隐私与安全策略：[SECURITY.md](SECURITY.md)

如果这个项目帮到了你的父母或家人，欢迎点一个 **Star** 支持！

## 免责声明与开源许可

> **健康免责声明**：本工具仅用于家庭日常血压数据的记录、整理与可视化辅助，不构成任何医疗诊断或用药建议；如出现血压明显异常或身体不适，请及时就医并遵医嘱。

本项目基于 [MIT License](LICENSE) 开源。
