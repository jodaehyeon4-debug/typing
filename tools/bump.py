# 캐시 무효화: 우리 코드의 상대 import 뒤에 ?v=버전 을 붙인다 (엔진 폴더는 제외)
import re, sys, glob, time
v = sys.argv[1] if len(sys.argv) > 1 else str(int(time.time()))
files = glob.glob('js/**/*.js', recursive=True) + ['arena/main.js', 'arena/raid.js', 'arena/sprites.js', 'arena/roster.js', 'arena/bosses.js', 'arena/cutin.js', 'index.html', 'teacher.html']
pat = re.compile(r"""((?:from|import)\s*\(?\s*['"])(\.{1,2}/[^'"?]+?\.(?:js|css))(\?v=[^'"]*)?(['"])""")
pat2 = re.compile(r"""((?:src|href)=")((?:js|css)/[^"?]+?\.(?:js|css))(\?v=[^"]*)?(")""")
for f in files:
    s = open(f, encoding='utf-8').read()
    n = pat.sub(lambda m: m.group(0) if '/engine/' in m.group(2) else m.group(1) + m.group(2) + '?v=' + v + m.group(4), s)
    n = pat2.sub(lambda m: m.group(1) + m.group(2) + '?v=' + v + m.group(4), n)
    if n != s: open(f, 'w', encoding='utf-8').write(n)
print('version', v)
