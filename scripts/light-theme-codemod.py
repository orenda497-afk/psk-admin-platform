#!/usr/bin/env python3
"""One-off, reviewable colour codemod: dark forest UI -> warm ivory/white UI. Touches only colour values in style properties and tailwind colour classes.
No logic, markup or text changes. Run from the repo root: python3 scripts/light-theme-codemod.py"""
import re, glob, os, sys
INK, MUTED, FAINT = '#1F3A32', '#4A5D55', '#66766E'
SKIP = ('src/website/', 'src/components/Sidebar.tsx', 'src/pages/Home.tsx', 'src/components/TopBar.tsx', 'src/components/Layout.tsx')
def white_a(m):
    a = float(m.group(1))
    return INK if a >= 0.80 else MUTED if a >= 0.50 else FAINT
RGBA_W = re.compile(r'rgba\(\s*255\s*,\s*255\s*,\s*255\s*,\s*([0-9.]+)\s*\)')
ACCENT_BG = re.compile(r'background(?:Color)?\s*:\s*[\'"`][^\'"`]*(#F29A13|#22C55E|#EF4444|#0B392F|#165546|#14513F|rgba\(242,154,19,0\.[89]|#DC2626|#16A34A|#2563EB|#3B82F6|#9A5B00|#8A5200)', re.I)
PASTEL = [  # (regex on the colour value, dark equivalent that reads on ivory/white)
    (re.compile(r'rgba\(\s*(?:242\s*,\s*154\s*,\s*19|255\s*,\s*215\s*,\s*0|255\s*,\s*149\s*,\s*0)\s*,\s*[0-9.]+\s*\)|#FFD700|#FF9500|#F29A13|#F5B942|#FFB74D|rgba\(\s*255\s*,\s*183\s*,\s*(?:77|50)\s*,\s*[0-9.]+\s*\)|#FFA726|#F59E0B|#FBBF24', re.I), '#8A5200'),
    (re.compile(r'rgba\(\s*129\s*,\s*199\s*,\s*132\s*,\s*[0-9.]+\s*\)|#81C784|#4ADE80|#22C55E|#66BB6A', re.I), '#166534'),
    (re.compile(r'rgba\(\s*100\s*,\s*181\s*,\s*246\s*,\s*[0-9.]+\s*\)|#64B5F6|#60A5FA|#38BDF8', re.I), '#1E4E79'),
    (re.compile(r'rgba\(\s*239\s*,\s*(?:154|120)\s*,\s*(?:154|120)\s*,\s*[0-9.]+\s*\)|#EF9A9A|#F87171|#EF4444|#E57373|rgba\(\s*231\s*,\s*76\s*,\s*60\s*,\s*[0-9.]+\s*\)', re.I), '#9B2C2C'),
    (re.compile(r'rgba\(\s*206\s*,\s*147\s*,\s*216\s*,\s*[0-9.]+\s*\)|#CE93D8|#C084FC|#A78BFA', re.I), '#5B3A8C'),
]
def map_color_prop(line):
    def sub(m):
        q, v = m.group(1), m.group(2)
        vl = v.strip().lower()
        if RGBA_W.fullmatch(v.strip()): return f"color:{q}{RGBA_W.sub(white_a, v.strip())}{q}"
        if vl in ('#f1f5f9', '#e2e8f0', '#cbd5e1'): return f"color:{q}{INK}{q}"
        if vl in ('#94a3b8', '#64748b'): return f"color:{q}{MUTED}{q}"
        if vl in ('#fff', '#ffffff', 'white') and not ACCENT_BG.search(line): return f"color:{q}{INK}{q}"
        if not ACCENT_BG.search(line):
            for rx, dark in PASTEL:
                if rx.fullmatch(v.strip()): return f"color:{q}{dark}{q}"
        return m.group(0)
    return re.sub(r'(?<![A-Za-z-])color\s*:\s*([\'"`])([^\'"`]*)\1', lambda m: sub(m), line)
SOLID = {'#0b392f': '#F8F7F3', '#072a22': '#F1F4EE', '#11483b': '#FFFFFF', '#165546': '#F3F6F0', '#14513f': '#EEF3EA'}
def map_bg_value(v):
    v = re.sub(r'#[0-9A-Fa-f]{6}\b', lambda m: SOLID.get(m.group(0).lower(), m.group(0)), v)
    v = re.sub(r'rgba\(\s*(?:7,\s*42,\s*34|17,\s*72,\s*59|8,\s*48,\s*39|22,\s*85,\s*70)\s*,\s*([0-9.]+)\s*\)', lambda m: f"rgba(255,255,255,{max(float(m.group(1)),0.9):.2f})", v)
    v = RGBA_W.sub(lambda m: 'rgba(255,255,255,0.78)' if float(m.group(1)) <= 0.12 else 'rgba(11,57,47,0.07)', v)
    return v
def map_props(line):
    line = re.sub(r'(?<![A-Za-z-])(background(?:Color|Image)?|background)(\s*:\s*)([\'"`])([^\'"`]*)\3', lambda m: f"{m.group(1)}{m.group(2)}{m.group(3)}{map_bg_value(m.group(4))}{m.group(3)}", line)
    line = re.sub(r'(?<![A-Za-z])(border(?:Top|Bottom|Left|Right|Color)?)(\s*:\s*)([\'"`])([^\'"`]*)\3', lambda m: f"{m.group(1)}{m.group(2)}{m.group(3)}{RGBA_W.sub('rgba(11,57,47,0.14)', m.group(4))}{m.group(3)}", line)
    line = re.sub(r'(?<![A-Za-z])(boxShadow)(\s*:\s*)([\'"`])([^\'"`]*)\3', lambda m: f"{m.group(1)}{m.group(2)}{m.group(3)}{re.sub(r'rgba\(0,\s*0,\s*0,\s*([0-9.]+)\)', lambda k: f'rgba(11,57,47,{min(float(k.group(1))*0.35,0.25):.2f})', m.group(4))}{m.group(3)}", line)
    return line
TW = [(r'\btext-white\b', 'text-[#1F3A32]'), (r'\btext-slate-(200|300)\b', 'text-[#1F3A32]'), (r'\btext-slate-(400|500|600)\b', 'text-[#4A5D55]'), (r'\bborder-slate-(500|600|700|800)(/\d+)?\b', 'border-[#D3DBD1]'), (r'\bbg-slate-(700|800)(/\d+)?\b', 'bg-[#EEF1EC]'), (r'\bbg-psk-bg-base\b', 'bg-[#F8F7F3]')]
n = 0
for f in glob.glob('src/**/*.tsx', recursive=True):
    if f.startswith(SKIP): continue
    s = open(f).read(); out = []
    for line in s.split('\n'):
        l2 = map_props(map_color_prop(line))
        if 'className' in l2:
            for a, b in TW: l2 = re.sub(a, b, l2)
        out.append(l2)
    t = '\n'.join(out)
    if t != s: open(f, 'w').write(t); n += 1
print('files changed', n)
