---
name: creator-cover
version: 1.0.0
license: MIT
description: "TRIGGER: 封面/做封面/视频封面/抖音封面/小红书封面。博主风封面三件套：黑底荧光大字+引号高亮块+人物抠图。产出 3 尺寸 PNG。"
argument-hint: "Provide title (and optionally a person photo / video frame)"
metadata: { "openclaw": { "emoji": "🎨", "os": ["darwin", "linux", "win32"], "requires": { "bins": ["python3", "chrome", "ffmpeg"] } } }
---

# 博主风封面三件套

> 参考抖音 AI 博主封面流行打法——**人物抠图 + 荧光超大字 + 固定版式**。
> 左上角徽标用 `--badge` 自定义（默认不显示，不写死任何品牌）。

**依赖（如实声明）**：
- **必须**：Python 3（纯标准库）+ Chrome/Chromium（headless 截图渲染，脚本自动找系统 Chrome）
- **可选**：`ffmpeg`（仅 `--video` 抽帧时用）；人物抠图 `cutout_person.py` 需额外 `pip install rembg[cpu]`（首次运行自动下载 u2net 模型 ~170MB；本机装不上时可在任意带 rembg 的 Linux 容器里跑）

## 一句话流程

```bash
cd <skill>/scripts
python3 make_creator_covers.py --title '标题"高亮词"' --subtitle "实战 EP0X" \
  --chips "保姆级教程,提示词模板" --hook "告别加班！" --badge "YOUR BRAND" \
  --person me.png --out-dir out/
```

产出：`out/cover_creator_16x9.png`（B站/抖音横）`_3x4.png`（小红书）`_1x1.png`（方图）。

## 参数

| 参数 | 说明 |
|------|------|
| `--title` | 必填。中文引号""包的部分自动渲染成荧光高亮块 |
| `--subtitle` | 副标题（灰字） |
| `--chips` | 逗号分隔的绿色对勾标签，默认"保姆级教程,提示词模板" |
| `--badge` | 左上角徽标文字（可选，默认不显示） |
| `--hook` | 右上角红色钩子，如 `--hook "1分钟搞定"`（可选） |
| `--person` | 透明底人物 PNG，叠左下角带荧光轮廓光（可选，三件套的灵魂） |
| `--video`+`--frame-at N` | 从视频第 N 秒抽帧当右侧截图（可选，需 ffmpeg）|
| `--frame` | 直接给截图文件（可选）|

## ⚠️ 顶部安全区（出封面必看）

**App 缩略图会裁掉封面顶部**。抖音/快手/视频号的信息流预览、个人主页网格，
显示的不是完整封面——上下各裁掉一截（常见 10~15%），**顶部先被吃掉**。

**规矩**：
- 顶部留白 **≥ 画面高度的 12%**（1080×1920 → ≥230px；1080×1440 → ≥173px）
- 标题第一行的顶端必须落在安全区内，不能贴顶
- 判断标准：按 App 缩略图比例裁一遍，标题还得完整看得见

**自检法**：出图后用 `ffmpeg -vf "crop=iw:ih*0.85:0:ih*0.12"` 裁出缩略图视角看一眼，
标题被切了就再往下挪。

**让模型直接画字（GPT Image / Grok）时必须写位置**：
prompt 里加一句位置约束，例如——
「标题文字位于画面上方 **22%~38%** 区域，**顶部 20% 保持干净留白，不放任何文字**；
副标题紧接标题下方。」
**不写这句，模型默认会把字顶到最上面**——有一期封面主标题从 3% 处起，
真发出去缩略图里标题是残缺的、信息流里根本看不到完整标题，等于白做。

## 人物抠图（--person 的料怎么来）

方式一：本机能装 rembg 就直接跑：

```bash
pip install "rembg[cpu]"
python3 scripts/cutout_person.py 照片.jpg me.png
```

方式二：本机装不上（老系统 Python / 无编译环境常见），在任意带 rembg 的 Linux 容器里跑：

```bash
docker cp 照片.jpg <容器>:/tmp/p.jpg
docker exec <容器> python3 -c "
from rembg import remove
open('/tmp/p.png','wb').write(remove(open('/tmp/p.jpg','rb').read()))"
docker cp <容器>:/tmp/p.png me.png
```

拍照要点（学博主）：半身、右手指点、表情夸张一点，背景无所谓（会被抠掉）。
定好人设后固定用同一张抠图，每期复用，观众才有辨认度。

## 踩过的坑（别再试）

1. **老系统装 rembg 容易翻车**：系统 Python 太老或无预编译 wheel 时 llvmlite 编译失败——走上面的容器方式绕开。
2. **Chrome headless 不传 `--default-background-color=0`**：新 Chrome 要求 hex 值，传 0 静默不写截图。脚本已处理。
3. **文件 URL 用 `Path.as_uri()`**：硬拼 `file:///` 在 Mac 变四个斜杠。脚本已处理。
4. **字号别保守**：标题占宽 12.5-15.5%、倾斜+黑描边+荧光外发光是这套版式的识别度所在，别往回调。

## ⚠️ 实战教训（真人视频封面翻车）

**翻车**：出的"真人帧全屏+大字"三版一版都没被采用——**字挡脸了**，最后手工贴了几个字上传。

**两条根因**：
1. **字位置错了**：字压在上方，但竖屏访谈视频里人脸就在中上部——**字必须放底部，或避开脸区**。默认应把字放底部。
2. **版式过复杂**：叠了大字+徽标+hook 红块+副标题；用户要的其实只是「**几个字**」。封面需求先问清"几个字 / 大字还是小字 / 放哪"，别默认上全套。

**下次做真人视频封面，先自问**：脸在哪？字压哪儿不挡脸？（访谈竖屏：脸中上→字放下 1/3）
