"""Builds www/ for the Android app: the CLEARSCAN page becomes app.html, a small starter page becomes index.html."""
import os, shutil
root = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); www = os.path.join(root, 'www')
shutil.rmtree(www, ignore_errors=True); os.makedirs(www)
for f in sorted(os.listdir(root)):
    p = os.path.join(root, f)
    if not os.path.isfile(p) or f.startswith('.') or f in ('package.json', 'package-lock.json', 'capacitor.config.json') or f.endswith('.md'): continue
    if f == 'index.html': shutil.copy(p, os.path.join(www, 'app.html'))
    elif f.endswith(('.js', '.txt', '.wasm', '.css', '.json', '.png')): shutil.copy(p, os.path.join(www, f))
shutil.copy(os.path.join(root, 'tools', 'boot.html'), os.path.join(www, 'index.html'))
print(len(os.listdir(www)), 'files in www')
