---
name: screenshot-annotate
version: 1.0.0
license: MIT
description: "TRIGGER: 标图/截图标注/圈出来/这个在哪/这个是什么/在图上标/annotate screenshot/red circle/mark up image。给用户发来的截图做圈注、红框、箭头、中文标签，标好输出标注后的图片文件。PIL 画图 + 视觉校准坐标，不猜位置。"
---

# 截图标注

用户发来截图问「这个在哪 / 这个是什么 / 帮我圈出来」时用本技能：**看图 → 定位 → 画 → 用眼睛校准 → 回传**。

核心纪律：**坐标不许猜**。画完必须裁一小块出来"看"一眼，确认套中了目标行，再定稿。

## 流程

### 1. 看图
- 图片原生块已经在上下文里 → **直接看，不要再调 `my_eyes`**（重复调用 = 同一份图花两遍 token）。
- 图片只在磁盘上（翻旧文件、调用方只给路径）→ 用 `my_eyes` 看。

### 2. 定位
用 `my_eyes` 问**具体可量的问题**，例如：
> "红圈套住的是哪一行文字？套得准不准？"

坐标按**图片实际像素**（用 PIL 读到的 `im.size`），不是元数据里宣称的尺寸（iPhone 截图常被标成 1080×2336，实际文件可能是 925×2000）。

### 3. 画
```bash
python3 scripts/annotate.py --src <in> --out <out.png> \
  --circle "x,y" --label "点这个" --label-at "x,y" \
  --arrow "x1,y1,x2,y2" --banner "往上滑" --banner-at "x1,y1,x2,y2"
```
参数：`--circle`（可重复）/ `--label` + `--label-at`（成对）/ `--arrow` / `--banner` + `--banner-at` / `--font-size` / `--fill` / `--label-bg` / `--font`（指定字体文件）。

### 4. 校准（必做）
```bash
python3 -c "import os,tempfile; from PIL import Image; p=os.path.join(tempfile.gettempdir(),'annotate-check.png'); Image.open('<out.png>').convert('RGB').crop((x1,y1,x2,y2)).save(p); print(p)"
```
然后用 `my_eyes` 看打印出来的那个路径：圈歪了就挪坐标重画，**最多两轮**。（用系统临时目录而不是 `/tmp`，Windows 上没有 `/tmp`。）

### 5. 回传
把标注后的图片文件发送给用户，附一句说明（人话，别复述图上每个字）。
图片保存到本地后直接作为输出交付。

## 字体
脚本自动挑系统自带的中文字体：Linux 用 Noto CJK，macOS 用黑体-简 / 冬青黑体，Windows 用微软雅黑。
输出里出现「⚠ 没找到中文字体」= 这台机器一个中文字体都没有，标签里的中文会画成方块——装一个（Ubuntu：`sudo apt install fonts-noto-cjk`），或加 `--font <字体文件>` 指定一个带汉字的 `.ttf` / `.ttc` / `.otf`。
`--font` 指的文件加载不了时脚本直接报错，不会悄悄换一个字体。

## 坑

- **别把整屏标满**：一张图最多 1–2 个标注，圈要套准"行"，不是套准"点"。
- **红底白字**在浅色截图上最显眼；深色截图用黄框（`--fill 255,220,0`）。
- 标注文字写**动作**（「点这里」「往下滑」），不要写解释。
- 涉及**授权码/密码的截图**：不复述、不标注出来；提醒用户打码。

## 依赖
Pillow（`python3 -c "import PIL"`）。没有就 `python3 -m pip install pillow`；提示 `externally-managed-environment`（Homebrew 装的 Python）就在后面加 `--break-system-packages`。
Windows 上命令里的 `python3` 写成 `python`。
