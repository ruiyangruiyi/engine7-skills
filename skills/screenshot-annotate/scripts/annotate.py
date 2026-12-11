#!/usr/bin/env python3
"""截图标注小工具（把"你看图 → 圈重点 → 写说明"这套变成一条命令）

用法示例：
  python3 scripts/annotate.py --src in.jpg --out out.png \
      --circle "110,1330" --label "点这里 → 權限" --label-at "300,1240" \
      --arrow "300,1290,175,1330" --banner "往上滑" --banner-at "30,40,895,210"

参数：
  --src/--out      输入图 / 输出图
  --circle "x,y"   在 (x,y) 画红圈（可重复）
  --label "文字"    画红底白字标签
  --label-at "x,y"  标签左上角坐标
  --arrow "x1,y1,x2,y2"  画红箭头（带箭头三角）
  --banner "文字"   顶部红底横幅
  --banner-at "x1,y1,x2,y2"
  --font-size / --fill / --label-bg
  --font "字体文件"  指定字体（.ttf / .ttc / .otf）；不传=自动找系统自带的中文字体
坐标按图片原始像素（用 PIL 读到的实际尺寸，不是手机截图的宣称尺寸）。
"""
import argparse
import sys

try:
    from PIL import Image, ImageDraw, ImageFont
except ImportError:
    sys.exit("没装 Pillow（画图要用）。装法：python3 -m pip install pillow；"
             "提示 externally-managed-environment 就在后面加 --break-system-packages")

# 系统自带的中文字体，按平台分组（本平台的排最前）。.ttc 里装着多国字形，第二项是取第几款。
# 一个都加载不了时，中文标签会画成方块——那时会退到下面的拉丁字体并提示。
CJK_FONTS = {
    "linux": [
        ("/usr/share/fonts/opentype/noto/NotoSansCJK-Bold.ttc", 0),
        ("/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc", 0),
        ("/usr/share/fonts/noto-cjk/NotoSansCJK-Bold.ttc", 0),
        ("/usr/share/fonts/truetype/wqy/wqy-zenhei.ttc", 0),
    ],
    "darwin": [
        ("/System/Library/Fonts/STHeiti Medium.ttc", 1),              # 黑体-简 中黑
        ("/System/Library/Fonts/Hiragino Sans GB.ttc", 2),            # 冬青黑体 简体 W6
        ("/System/Library/Fonts/Hiragino Sans GB.ttc", 0),            # 冬青黑体 简体 W3
        ("/System/Library/Fonts/Supplemental/Arial Unicode.ttf", 0),
        ("/Library/Fonts/Arial Unicode.ttf", 0),
    ],
    "win32": [
        ("C:/Windows/Fonts/msyhbd.ttc", 0),                           # 微软雅黑 粗
        ("C:/Windows/Fonts/msyh.ttc", 0),                             # 微软雅黑
        ("C:/Windows/Fonts/simhei.ttf", 0),                           # 黑体
    ],
}
# 不带汉字的拉丁字体：只有上面的全都加载不了时才用
NON_CJK_FALLBACK = [("/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf", 0)]


def load_face(path, index, size):
    try:
        return ImageFont.truetype(path, size, index=index)
    except Exception:
        return None


def find_cjk_font():
    """本机第一个能加载的中文字体，返回 (路径, 序号)；一个都没有返回 None"""
    mine = [sys.platform] if sys.platform in CJK_FONTS else []
    for key in mine + [k for k in CJK_FONTS if k not in mine]:
        for path, index in CJK_FONTS[key]:
            if load_face(path, index, 20) is not None:
                return (path, index)
    return None


def pick_font(size, path=None):
    """返回字体。path 是 --font 指定的字体文件：加载不了直接报错退出，不悄悄换一个。
    没指定就用系统自带的中文字体；一个都没有才退到拉丁字体，并提示中文会变方块。"""
    if path:
        font = load_face(path, 0, size)
        if font is None:
            sys.exit(f"ERR: --font 指定的字体加载不了：{path}。换一个 .ttf / .ttc / .otf 文件的完整路径再试")
        return font
    found = find_cjk_font()
    if found:
        font = load_face(found[0], found[1], size)
        if font is not None:
            return font
    font = None
    for candidate, index in NON_CJK_FALLBACK:
        font = load_face(candidate, index, size)
        if font is not None:
            break
    print("⚠ 没找到中文字体：标签里的中文会画成方块。装一个（Ubuntu：sudo apt install fonts-noto-cjk；"
          "macOS / Windows 本该系统自带，没有说明系统被精简过），或用 --font 指定一个带汉字的字体文件",
          file=sys.stderr)
    return font or ImageFont.load_default()


def xy(s):
    return tuple(int(v) for v in s.split(","))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--src", required=True)
    ap.add_argument("--out", required=True)
    ap.add_argument("--circle", action="append", default=[])
    ap.add_argument("--label", action="append", default=[])
    ap.add_argument("--label-at", action="append", default=[])
    ap.add_argument("--arrow", action="append", default=[])
    ap.add_argument("--banner")
    ap.add_argument("--banner-at")
    ap.add_argument("--font-size", type=int, default=48)
    ap.add_argument("--font", help="字体文件路径（.ttf / .ttc / .otf）；不传=自动找系统自带的中文字体")
    ap.add_argument("--fill", default="255,0,0")
    ap.add_argument("--label-bg", default="255,0,0")
    a = ap.parse_args()

    im = Image.open(a.src).convert("RGB")
    d = ImageDraw.Draw(im)
    f = pick_font(a.font_size, path=a.font)
    fill = tuple(int(v) for v in a.fill.split(","))
    bg = tuple(int(v) for v in a.label_bg.split(","))

    for c in a.circle:
        x, y = xy(c)
        r = a.font_size // 2 + 22
        d.ellipse((x - r, y - r, x + r, y + r), outline=fill, width=10)

    for i, text in enumerate(a.label):
        pos = xy(a.label_at[i]) if i < len(a.label_at) else (40, 40 + i * (a.font_size + 20))
        w = int(d.textlength(text, font=f))
        d.rounded_rectangle((pos[0] - 18, pos[1] - 10, pos[0] + w + 18, pos[1] + a.font_size + 14),
                            radius=22, fill=bg)
        d.text(pos, text, font=f, fill=(255, 255, 255))

    for ar in a.arrow:
        x1, y1, x2, y2 = xy(ar)
        d.line((x1, y1, x2, y2), fill=fill, width=10)
        import math
        ang = math.atan2(y2 - y1, x2 - x1)
        L = 34
        for s in (2.6, -2.6):
            d.polygon([(x2, y2),
                       (x2 + L * math.cos(ang + s), y2 + L * math.sin(ang + s)),
                       (x2 + L * math.cos(ang + s / 2), y2 + L * math.sin(ang + s / 2))], fill=fill)

    if a.banner:
        box = xy(a.banner_at) if a.banner_at else (30, 40, im.width - 30, 40 + a.font_size * 3)
        d.rounded_rectangle(box, radius=26, fill=fill)
        d.text((box[0] + 28, box[1] + 22), a.banner, font=f, fill=(255, 255, 255))

    im.save(a.out)
    print(f"saved {a.out} ({im.width}x{im.height})")


if __name__ == "__main__":
    main()
