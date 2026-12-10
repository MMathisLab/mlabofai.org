"""Share pages for the 3D explorer's projects.

A link such as mlabofai.org/#cellseg3d always previews as the homepage, because
sites that build previews never see what follows the #. So each project also has a
small page, explore/<id>/, that carries its own title and image and then opens the
project on the homepage. Run after adding a project or changing its title line:

    python3 src/share.py

Images: assets/img/share/<id>.jpg (1200 x 630).
"""
import os, re, html
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
js = open(ROOT + '/assets/explore/explore.js').read()
plain = lambda t: re.sub(r'<[^>]+>', '', t).replace("\\'", "'")
for m in re.finditer(r"id:'([\w-]+)',stage:'\w+'.*?name:'([^']*)'.*?lead:(?:'((?:[^'\\]|\\.)*)'|\"([^\"]*)\")", js):
    pid, name, lead = m[1], plain(m[2]), plain(m[3] or m[4])
    if not os.path.exists(f'{ROOT}/assets/img/share/{pid}.jpg'):
        print('no image for', pid); continue
    e, url, img = html.escape, f'https://mlabofai.org/explore/{pid}/', f'https://mlabofai.org/assets/img/share/{pid}.jpg'
    title = f'{name} · M-Lab of Adaptive Intelligence'
    os.makedirs(f'{ROOT}/explore/{pid}', exist_ok=True)
    open(f'{ROOT}/explore/{pid}/index.html', 'w').write(f'''<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>{e(title)}</title>
  <meta name="description" content="{e(lead)}">
  <meta name="robots" content="noindex">
  <link rel="canonical" href="{url}">
  <meta property="og:type" content="website">
  <meta property="og:site_name" content="M-Lab of Adaptive Intelligence">
  <meta property="og:title" content="{e(title)}">
  <meta property="og:description" content="{e(lead)}">
  <meta property="og:url" content="{url}">
  <meta property="og:image" content="{img}">
  <meta property="og:image:width" content="1200">
  <meta property="og:image:height" content="630">
  <meta property="og:image:alt" content="{e(name)}: {e(lead)}">
  <meta name="twitter:card" content="summary_large_image">
  <link rel="icon" href="../../assets/img/favicon-64.png" type="image/png">
  <style>html{{background:#000;color:#b4b0c8;font:18px system-ui,sans-serif}}a{{color:#2dd4c4}}p{{padding:24px}}</style>
  <script>location.replace("../../#{pid}")</script>
</head>
<body><p><a href="../../#{pid}">Open {e(name)}</a></p></body>
</html>
''')
    print('wrote', f'explore/{pid}/', '|', name, '|', lead)
