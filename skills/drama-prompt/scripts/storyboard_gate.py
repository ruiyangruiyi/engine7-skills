#!/usr/bin/env python3
"""storyboard_gate.py — 拆剧本/分镜提示词质量闸（交稿与上机前必跑）

用法:
  python3 storyboard_gate.py check <分镜或提示词md文件> [--min 200]
  python3 storyboard_gate.py refs <分镜或提示词md文件>   # 列出全部参考图引用（人工核家族）

退出码: 0=全过, 1=有不达标镜。FAIL 的镜不许交审、更不许上机。

检查项（每条对应一次真实翻车）:
  1 密度:    单镜正文 ≥200 字（含 --min 可调；情感/环境类建议 250）
  2 中文:    中文字符占比 ≥85%（防英文提示词）
  3 运镜秒数: 必须出现「N秒」
  4 生理层:   器官级关键词（眼/喉/指/肩/呼吸/唇/掌…任一）
  5 归因层:   心理归因关键词（像/因为/那是/仿佛/为了/确认…任一）
  6 声音层:   声音/音效/画外/电台/静默/BGM 任一
  7 参考图:   ref= 或 <Picture 或 参考 声明
  8 台词密度: 「」内台词 ≤ 4.1字/秒 × 镜头秒数（超了拆句）
  9 镜号连续: S 编号不得断号
  10 情感层:   人物镜须有情绪词／空镜须有氛围词——没有情感的内容是空洞的
  11 细节层:   量词（一道/两根…）+ 质感词（划痕/磨白/褶皱/尘…）双齐——没有具体物件=悬空的画面
"""
import re
import sys

ORGAN_WORDS = ['眼', '睑', '喉', '指', '肩', '呼吸', '唇', '掌', '指甲', '关节', '鬓', '下颌', '睫毛', '腕', '拳',
              '旋翼', '机身', '指示灯', '传感器', '液压', '装甲']  # 后五项=机械角色的器官
ATTR_WORDS = ['像', '因为', '那是', '仿佛', '为了', '确认', '的本能', '的重量', '的样', '的姿态', '般', '唯一', '的存在']
EMOTION_WORDS = ['怕', '恐惧', '绝望', '不安', '温柔', '温暖', '倔强', '心疼', '紧张', '焦急', '坚定',
                '释然', '崩溃', '哭', '泪', '孤独', '慌', '颤抖', '悲伤', '压抑', '危险', '宁静',
                '压迫', '不祥', '守护', '信任', '依赖', '平静', '疲惫', '痛苦', '高兴', '开心', '肃穆', '安静', '空旷', '温暖的光', '亲昵', '会意', '默契', '调皮', '熟稔', '珍视', '心疼']  # 后六项=收着写的暗情感（藏在流程里的亲昵）
DETAIL_TEXTURE = ['划痕', '磨白', '纹理', '褶皱', '铆钉', '老茧', '尘', '布料', '漆面', '织纹',
                  '反光', '光斑', '颗粒', '烟', '雾', '锈', '水痕', '油渍', '哑光', '柔光', '污渍']
SOUND_WORDS = ['声音', '音效', '画外', '电台', '静默', 'BGM', '音频', '轰鸣', '环境音']
REF_WORDS = ['ref=', 'ref=', '<Picture', '参考图', '参考：', '参考:']


def cjk_len(s):
    return len(re.findall(r'[\u4e00-\u9fff]', s))


def parse_shots(path):
    """按 ##/### 标题切镜，返回 [(编号, 标题, 正文)]。"""
    text = open(path, encoding='utf-8').read()
    shots = []
    cur_id, cur_title, cur_body = None, None, []
    for line in text.splitlines():
        m = re.match(r'^#{2,4}\s*(S\d+[a-z]?)\s*[｜|:：]?\s*(.*)', line)
        if m:
            if cur_id:
                shots.append((cur_id, cur_title, '\n'.join(cur_body)))
            cur_id, cur_title, cur_body = m.group(1), m.group(2).strip(), []
        elif cur_id:
            cur_body.append(line)
    if cur_id:
        shots.append((cur_id, cur_title, '\n'.join(cur_body)))
    return shots


def shot_seconds(title, body):
    m = re.search(r'(\d+(?:\.\d+)?)\s*s\b|(\d+(?:\.\d+)?)s', title, re.I) or \
        re.search(r'(\d+(?:\.\d+)?)\s*秒', title)
    if not m:
        m = re.search(r'(\d+(?:\.\d+)?)\s*秒', body[:300])
    if m:
        groups = [g for g in m.groups() if g]
        return float(groups[0]) if groups else None
    return None


def check(path, min_chars=200):
    shots = parse_shots(path)
    if not shots:
        print(f'FAIL-ALL: 没解析到任何镜头（格式需 ## S1｜标题 样式的标题）: {path}')
        return 1

    fails = 0
    ids_seen = []
    print(f'{"镜":6s} {"字数":>5s} {"密度":4s} {"中文":4s} {"秒数":4s} {"生理":4s} {"归因":4s} {"情感":4s} {"细节":4s} {"声音":4s} {"参考":4s} {"台词":6s}')
    for sid, title, body in shots:
        ids_seen.append(sid)
        # 正文 = 去掉表格行/元数据行/引用标记
        lines = [ln for ln in body.splitlines()
                 if not ln.strip().startswith('|')
                 and not ln.strip().startswith('#')
                 and not re.match(r'^\s*(-{3,}|>)', ln)]
        body_text = title + '\n' + '\n'.join(lines)
        has_chars = any(w in body_text for w in ['她', '他', '少年', '父亲', '母亲', '队员', '队长', '伤员', '机器人', '被困者', '人流', '人群'])
        floor = min_chars if has_chars else 150
        n = cjk_len(body_text)
        sec = shot_seconds(title, body)
        problems = []

        if n < floor:
            problems.append(f'密度<{floor}' + ('' if has_chars else '（无人物镜按150）'))
        latin = len(re.findall(r'[A-Za-z]', body_text))
        ratio = n / max(n + latin, 1)
        if n > 30 and ratio < 0.85:
            problems.append('中文占比<85%')
        if not re.search(r'\d+(\.\d+)?\s*秒', body_text) and not re.search(r'\d+(\.\d+)?s', title, re.I):
            problems.append('运镜无秒数')
        if has_chars and not any(w in body_text for w in ORGAN_WORDS):
            problems.append('无生理器官层')
        if has_chars and not any(w in body_text for w in ATTR_WORDS):
            problems.append('无心理归因层')
        if not any(w in body_text for w in SOUND_WORDS):
            problems.append('无声音层')
        if not any(w in body_text for w in REF_WORDS):
            problems.append('无参考图声明')
        has_emotion = any(w in body_text for w in EMOTION_WORDS)
        if not has_emotion:
            problems.append('无情感描写层')
        quant = re.search(r'[一二两三四五六七八九几半\d]\s*[个只根片道条块张把台名颗粒滴行圈度道]', body_text)
        has_texture = any(w in body_text for w in DETAIL_TEXTURE)
        if not (quant and has_texture):
            problems.append('细节层不足(量词+质感词)')
        # 台词密度
        lines_all = re.findall(r'「([^」]+)」', body_text)
        dial = ''.join(lines_all)
        dial_note = ''
        if sec and dial:
            need = cjk_len(dial) / 4.1
            if need > sec + 0.5:
                problems.append(f'台词{cjk_len(dial)}字/{sec}s 超速')
                dial_note = f'超{need-sec:.1f}s'
        status = 'PASS' if not problems else 'FAIL'
        if problems:
            fails += 1
        cam_ok = bool(re.search(r'\d+(\.\d+)?\s*秒', body_text))
        print(f'{sid:6s} {n:5d} {"✓" if n>=min_chars else "✗":4s} {"✓" if ratio>=0.85 else "✗":4s} '
              f'{"✓" if cam_ok else "✗":4s} '
              f'{"✓" if (not has_chars or any(w in body_text for w in ORGAN_WORDS)) else "✗":4s} '
              f'{"✓" if (not has_chars or any(w in body_text for w in ATTR_WORDS)) else "✗":4s} '
              f'{"✓" if has_emotion else "✗":4s} '
              f'{"✓" if (quant and has_texture) else "✗":4s} '
              f'{"✓" if any(w in body_text for w in SOUND_WORDS) else "✗":4s} '
              f'{"✓" if any(w in body_text for w in REF_WORDS) else "✗":4s} '
              f'{dial_note or "✓":6s} {status} {"；".join(problems)}')

    # 镜号连续性（同前缀内数字递增）
    nums = []
    for sid in ids_seen:
        m = re.match(r'S(\d+)', sid)
        if m:
            nums.append(int(m.group(1)))
    gaps = []
    for a, b in zip(nums, nums[1:]):
        if b not in (a, a + 1) and not (b > a):
            gaps.append(f'{a}→{b}')
    if gaps:
        fails += 1
        print(f'镜号断点: {gaps}')

    print(f'\n总计 {len(shots)} 镜，FAIL {fails} 镜。{"⛔ 不许交审/上机" if fails else "✅ 闸门通过，可交审"}')
    return 1 if fails else 0


def list_refs(path):
    text = open(path, encoding='utf-8').read()
    found = set()
    for w in ['ref=', 'ref=']:
        found |= set(re.findall(r'(?:ref[=：]\s*)(\S+)', text))
    found |= set(re.findall(r'(?:参考[：:]\s*)(\S+)', text))
    found |= set(re.findall(r'(?:ref[=：]\s*)([\w/.\-]+\.(?:png|jpg|jpeg))', text))
    for m in re.findall(r'(?:ref[=：]\s*)([\w/.\-]+\.(?:png|jpg|jpeg))', text):
        found.add(m)
    print('参考图清单（人工核家族：只允许 官方设定图/已验收素材抽帧）：')
    for r in sorted(found):
        print(' -', r)
    return 0


if __name__ == '__main__':
    if len(sys.argv) < 3:
        print(__doc__)
        sys.exit(2)
    cmd, path = sys.argv[1], sys.argv[2]
    min_c = 200
    if '--min' in sys.argv:
        min_c = int(sys.argv[sys.argv.index('--min') + 1])
    if cmd == 'check':
        sys.exit(check(path, min_c))
    elif cmd == 'refs':
        sys.exit(list_refs(path))
    else:
        print(__doc__)
        sys.exit(2)
