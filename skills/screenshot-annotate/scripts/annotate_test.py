#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""annotate.py 的自检（不联网、不读用户图片）。用法：python3 scripts/annotate_test.py"""
import contextlib
import io
import os
import subprocess
import sys
import tempfile
import unittest
from unittest import mock

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import annotate  # noqa: E402
from PIL import Image, ImageDraw  # noqa: E402

TOFU = "\u0378"  # 没有任何字体会给它造字的码位：画出来就是「缺字方块」
NOWHERE = {"linux": [("/nonexistent/linux.ttc", 0)], "darwin": [("/nonexistent/mac.ttc", 0)],
           "win32": [("/nonexistent/win.ttc", 0)]}


def render(font, ch):
    im = Image.new("L", (200, 200), 0)
    ImageDraw.Draw(im).text((10, 10), ch, font=font, fill=255)   # 不指定颜色 Pillow 不上色，画出来永远是空的
    return im.tobytes()


def draws_chinese(font):
    """画出来的「中」既不能是空白，也不能和缺字方块一个样"""
    return render(font, "中") != render(font, TOFU) and render(font, "中") != Image.new("L", (200, 200), 0).tobytes()


def have_cjk_font(test):
    cjk = annotate.find_cjk_font()
    if not cjk:
        test.skipTest("这台机器没有中文字体，验不了")
    return cjk


class ExplicitFont(unittest.TestCase):
    def test_missing_font_file_is_an_error_not_a_silent_fallback(self):
        # 坏法：--font 指错了文件，脚本不吭声地换回默认字体，中文画成方块
        with self.assertRaises(SystemExit) as cm, contextlib.redirect_stderr(io.StringIO()):
            annotate.pick_font(40, path="/nonexistent/font.ttf")
        self.assertIn("/nonexistent/font.ttf", str(cm.exception))

    def test_given_font_is_the_one_used(self):
        # 坏法：--font 传了却被无视，仍然用自动挑的那个
        cjk = have_cjk_font(self)[0]
        with contextlib.redirect_stderr(io.StringIO()):
            font = annotate.pick_font(40, path=cjk)
        self.assertEqual(font.path, cjk)


class AutoFont(unittest.TestCase):
    def test_no_cjk_font_anywhere_warns_and_says_how_to_fix(self):
        # 坏法：机器上没有中文字体，脚本照样出图，中文全是方块，没人知道为什么
        err = io.StringIO()
        with mock.patch.object(annotate, "CJK_FONTS", NOWHERE), \
                mock.patch.object(annotate, "NON_CJK_FALLBACK", [("/nonexistent/latin.ttf", 0)]), \
                contextlib.redirect_stderr(err):
            annotate.pick_font(40)
        self.assertIn("中文字体", err.getvalue())
        self.assertIn("--font", err.getvalue())

    def test_cjk_font_wins_over_non_cjk_fallback(self):
        # 坏法：明明有中文字体，却先用上了不带汉字的拉丁兜底字体
        cjk = have_cjk_font(self)
        with mock.patch.dict(annotate.CJK_FONTS, {sys.platform: [cjk]}), \
                mock.patch.object(annotate, "NON_CJK_FALLBACK", [("/nonexistent/latin.ttf", 0)]), \
                contextlib.redirect_stderr(io.StringIO()):
            font = annotate.pick_font(40)
        self.assertEqual(font.path, cjk[0])

    def test_font_found_on_this_machine_really_draws_chinese(self):
        # 坏法：挑到的「中文字体」其实画不出汉字（比如 .ttc 里挑到的是纯拉丁那一款）
        cjk = have_cjk_font(self)
        with contextlib.redirect_stderr(io.StringIO()):
            font = annotate.pick_font(48)
        self.assertTrue(draws_chinese(font), f"{cjk} 画不出「中」")

    def test_quiet_when_a_cjk_font_exists(self):
        # 坏法：有中文字体也每次嚷嚷「没找到」，把人吓一跳
        have_cjk_font(self)
        err = io.StringIO()
        with contextlib.redirect_stderr(err):
            annotate.pick_font(40)
        self.assertEqual(err.getvalue(), "")


class MissingPillow(unittest.TestCase):
    def test_missing_pillow_says_how_to_install(self):
        # 坏法：没装 Pillow 时甩一段 Python 报错，agent 和用户都不知道该装什么
        code = ("import sys, runpy; sys.modules['PIL'] = None; "
                f"sys.argv = ['annotate.py', '--help']; runpy.run_path({os.path.join(os.path.dirname(os.path.abspath(__file__)), 'annotate.py')!r}, run_name='__main__')")
        r = subprocess.run([sys.executable, "-c", code], capture_output=True, text=True, timeout=60)
        self.assertNotEqual(r.returncode, 0)
        self.assertIn("pip install pillow", r.stderr + r.stdout)
        self.assertNotIn("Traceback", r.stderr)


class Draw(unittest.TestCase):
    def run_main(self, argv):
        with mock.patch.object(sys, "argv", ["annotate.py", *argv]), \
                contextlib.redirect_stdout(io.StringIO()), contextlib.redirect_stderr(io.StringIO()):
            annotate.main()

    def test_basic_annotation_keeps_image_size(self):
        # 回归守卫：改字体逻辑时别把基本绘制弄坏
        with tempfile.TemporaryDirectory() as d:
            src, out = os.path.join(d, "in.png"), os.path.join(d, "out.png")
            Image.new("RGB", (300, 200), "white").save(src)
            self.run_main(["--src", src, "--out", out, "--circle", "150,100", "--label", "点这里",
                           "--arrow", "60,40,140,95", "--banner", "往上滑"])
            with Image.open(out) as im:
                self.assertEqual(im.size, (300, 200))

    def test_bad_font_flag_stops_before_drawing_and_names_the_file(self):
        # 坏法：--font 指错也照样出一张方块字的图；或者只是含糊地报「参数不认识」
        with tempfile.TemporaryDirectory() as d:
            src, out = os.path.join(d, "in.png"), os.path.join(d, "out.png")
            Image.new("RGB", (300, 200), "white").save(src)
            with self.assertRaises(SystemExit) as cm:
                self.run_main(["--src", src, "--out", out, "--label", "点这里", "--font", "/nonexistent/font.ttf"])
            self.assertIn("/nonexistent/font.ttf", str(cm.exception))
            self.assertFalse(os.path.exists(out))


if __name__ == "__main__":
    unittest.main(verbosity=2)
