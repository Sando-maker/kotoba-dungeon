"""Keep the <link rel="modulepreload"> list in web/index.html equal to main.js's import graph.

Without it the browser finds the modules level by level (main.js -> ui -> sprites -> ...), one round trip each.

    py tools/preload.py          rewrite the list (run after adding or removing a module)
"""
import os, re

WEB = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'web')
START, END = '<!-- modulepreload: py tools/preload.py -->\n', '<!-- /modulepreload -->\n'
IMPORT = re.compile(r"^\s*(?:(?:import|export)\s[^;'\"=]*?\sfrom|import)\s*['\"](\.[^'\"]+)['\"]", re.M)


def read(path):
    with open(path, encoding='utf8') as f:
        return f.read()


def modules(entry='js/main.js'):
    """Every module main.js reaches, breadth first, without main.js itself."""
    order, queue = [entry], [entry]
    while queue:
        cur = queue.pop(0)
        for rel in IMPORT.findall(read(os.path.join(WEB, cur))):
            m = os.path.normpath(os.path.join(os.path.dirname(cur), rel)).replace(os.sep, '/')
            if m not in order:
                order.append(m)
                queue.append(m)
    return order[1:]


def block():
    return START + ''.join(f'<link rel="modulepreload" href="{m}">\n' for m in modules()) + END


def render(html):
    if START in html:
        return html[:html.index(START)] + block() + html[html.index(END) + len(END):]
    return html.replace('</head>', block() + '</head>')


if __name__ == '__main__':
    p = os.path.join(WEB, 'index.html')
    out = render(read(p))
    with open(p, 'w', encoding='utf8', newline='\n') as f:
        f.write(out)
    print(len(modules()), 'modules')
