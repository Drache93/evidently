#!/usr/bin/env python3
# Draws docs/flow-evidence.svg and docs/flow-ci.svg, the README's flowcharts: npm renders no mermaid.
# Run: python3 scripts/flows.py docs
import sys
from html import escape

BRASS, BRASS_DARK, INK, PARCH, PAPER, LINE = '#d9a441', '#a8782a', '#2a1a0c', '#f6edda', '#fbf6ea', '#7a5a2a'
FONT = "ui-sans-serif, -apple-system, 'Segoe UI', Helvetica, Arial, sans-serif"
W, H = 206, 66  # node size


def node(n):
    x, y, lines, kind = n['x'], n['y'], n['lines'], n['kind']
    out = []
    if kind == 'cmd':
        k = 14
        pts = f"{x+k},{y} {x+W-k},{y} {x+W},{y+H/2} {x+W-k},{y+H} {x+k},{y+H} {x},{y+H/2}"
        out.append(f'<polygon points="{pts}" fill="{BRASS}" stroke="{BRASS_DARK}" stroke-width="1.5"/>')
    else:
        out.append(f'<rect x="{x}" y="{y}" width="{W}" height="{H}" rx="8" fill="{PARCH}" stroke="{BRASS_DARK}" stroke-width="1.5"/>')
    cy = y + H / 2 - (len(lines) - 1) * 10
    for i, t in enumerate(lines):
        weight = 'bold' if i == 0 else 'normal'
        size = 17 if i == 0 else 14.5
        out.append(f'<text x="{x+W/2}" y="{cy + i*21}" text-anchor="middle" dominant-baseline="middle" font-size="{size}" font-weight="{weight}" fill="{INK}">{escape(t)}</text>')
    return '\n  '.join(out)


def port(n, side):
    x, y = n['x'], n['y']
    return {'l': (x, y + H / 2), 'r': (x + W, y + H / 2), 't': (x + W / 2, y), 'b': (x + W / 2, y + H)}[side]


def edge(a, b, label=None, dashed=False):
    (x1, y1), (x2, y2) = port(a, 'r'), port(b, 'l')
    mx = (x1 + x2) / 2
    d = f"M{x1},{y1} C{mx},{y1} {mx},{y2} {x2 - 2},{y2}"
    dash = ' stroke-dasharray="6 5"' if dashed else ''
    out = [f'<path d="{d}" fill="none" stroke="{LINE}" stroke-width="1.6"{dash} marker-end="url(#arrow)"/>']
    if label:
        lx, ly = mx, (y1 + y2) / 2
        w = len(label) * 7 + 14
        out.append(f'<rect x="{lx - w/2}" y="{ly - 11}" width="{w}" height="22" rx="4" fill="{PAPER}"/>')
        out.append(f'<text x="{lx}" y="{ly}" text-anchor="middle" dominant-baseline="middle" font-size="12.5" font-style="italic" fill="{LINE}">{escape(label)}</text>')
    return '\n  '.join(out)


def svg(width, height, nodes, edges, title, extra=()):
    body = [edge(*e) for e in edges] + list(extra) + [node(n) for n in nodes]
    return f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {width} {height}" width="{width}" height="{height}" font-family="{FONT}" role="img" aria-label="{escape(title)}">
  <title>{escape(title)}</title>
  <defs><marker id="arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="8" markerHeight="8" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="{LINE}"/></marker></defs>
  <rect width="{width}" height="{height}" rx="12" fill="{PAPER}" stroke="{BRASS_DARK}" stroke-opacity="0.35"/>
  {chr(10).join('  ' + b for b in body).lstrip()}
</svg>
'''


def evidence():
    gaps, pad = [38, 38, 112, 112], 24
    col = lambda i: pad + i * W + sum(gaps[:i])
    top, mid, bot = 24, 104, 184
    n = {
        'R': dict(x=col(0), y=mid, lines=['📋 requirements.md', 'acceptance criteria'], kind='file'),
        'C': dict(x=col(1), y=mid, lines=['📜 contract.md', 'numbered rules + checks'], kind='file'),
        'L': dict(x=col(2), y=top, lines=['evidently lint'], kind='cmd'),
        'S': dict(x=col(2), y=bot, lines=['🎲 seeded scenarios', 'drive the real code'], kind='file'),
        'P': dict(x=col(3), y=mid, lines=['evidently run'], kind='cmd'),
        'M': dict(x=col(4), y=top + 20, lines=['✅ manifest.md', 'the evidence'], kind='file'),
        'D': dict(x=col(4), y=bot - 20, lines=['🔁 evidently replay', 'step · events · 🐻 bugbear'], kind='file'),
    }
    e = [(n['R'], n['C']), (n['C'], n['L']), (n['C'], n['S']), (n['C'], n['P']), (n['S'], n['P'], 'event traces'),
         (n['P'], n['M']), (n['P'], n['D'], 'a failing seed', True)]
    return svg(col(4) + W + pad, bot + H + 24, n.values(), e,
               'requirements.md feeds contract.md; evidently lint checks the contract; seeded scenarios drive the real code and emit event traces; evidently run checks the traces against the contract and writes manifest.md, the evidence; a failing seed goes to evidently replay, step and events, and bugbear')


def ci():
    global W
    W = 186
    gx, pad, y, y2 = 40, 24, 24, 24 + H + 56
    col = lambda i: pad + i * (W + gx)
    steps = [(['lint'], 'cmd'), (['after', 'the code as it is'], 'file'), (['before', "the base's code"], 'file'),
             (['bugs', 'each put back'], 'file'), (['other lanes', 'e.g. mixed versions'], 'file'),
             (['e2e lanes', 'sandboxed, screenshots'], 'file'), (['📋 report.md', '+ step summary'], 'file')]
    n = [dict(x=col(i % 4), y=y if i < 4 else y2, lines=l, kind=k) for i, (l, k) in enumerate(steps)]
    e = [(n[i], n[i + 1]) for i in range(len(n) - 1) if i != 3]
    (x1, y1), (x2, y3) = port(n[3], 'b'), port(n[4], 't')
    ym = (y1 + y3) / 2
    wrap = f'<path d="M{x1},{y1} V{ym - 10} Q{x1},{ym} {x1 - 10},{ym} H{x2 + 10} Q{x2},{ym} {x2},{ym + 10} V{y3 - 2}" fill="none" stroke="{LINE}" stroke-width="1.6" marker-end="url(#arrow)"/>'
    out = svg(col(4) - gx + pad, y2 + H + 24, n, e,
              'evidently ci runs in order: lint; after, the code as it is; before, the base code; bugs, each put back; other lanes such as mixed versions; e2e lanes, sandboxed with screenshots; then writes .evidently/ci/report.md and the GitHub step summary', [wrap])
    W = 206
    return out


open(sys.argv[1] + '/flow-evidence.svg', 'w').write(evidence())
open(sys.argv[1] + '/flow-ci.svg', 'w').write(ci())
