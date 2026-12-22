#!/usr/bin/env python3
"""Publish current files via authenticated GitHub Git database API."""
import base64, json, pathlib, subprocess, sys

repo = pathlib.Path(__file__).resolve().parents[1]
owner = 'Louisvuittonty/hentaipark-cup2d'
files = ['.gitattributes', 'LICENSE', 'README.md', 'cup2d.js', 'index.json',
         'tools/update-index.mjs', 'tools/verify.mjs', 'tools/publish_api.py']


def api(endpoint, payload=None, method='POST'):
    tmp = repo / '.api-payload.json'
    cmd = ['gh', 'api', endpoint, '--method', method]
    if payload is not None:
        tmp.write_text(json.dumps(payload, ensure_ascii=False), encoding='utf-8')
        cmd += ['--input', str(tmp)]
    try:
        result = subprocess.run(cmd, check=True, capture_output=True, text=True)
        return json.loads(result.stdout)
    except subprocess.CalledProcessError as error:
        raise RuntimeError(error.stderr.strip() or f'gh api failed: {endpoint}') from error
    finally:
        if tmp.exists():
            tmp.unlink()


# Git Database endpoints reject blob creation while the repository has no commit.
# Bootstrap an empty repository with the README using the Contents API first.
ref_endpoint = f'repos/{owner}/git/ref/heads/main'
ref_check = subprocess.run(['gh', 'api', ref_endpoint], capture_output=True, text=True)
if ref_check.returncode:
    if 'empty' not in ref_check.stderr.lower() and '409' not in ref_check.stderr:
        raise RuntimeError(ref_check.stderr.strip() or 'could not read main branch')
    readme = (repo / 'README.md').read_bytes()
    first = api(f'repos/{owner}/contents/README.md', {
        'message': 'docs: initialize Cup2D repository',
        'content': base64.b64encode(readme).decode('ascii'),
        'branch': 'main',
    }, 'PUT')
    print('initialized main', first['commit']['sha'])

ref = api(ref_endpoint, method='GET')
parent_sha = ref['object']['sha']
parent = api(f'repos/{owner}/git/commits/{parent_sha}', method='GET')
base_tree = parent['tree']['sha']

blobs = []
for name in files:
    content = (repo / name).read_bytes()
    blob = api(f'repos/{owner}/git/blobs', {
        'content': base64.b64encode(content).decode('ascii'), 'encoding': 'base64'
    })
    blobs.append({'path': name, 'mode': '100644', 'type': 'blob', 'sha': blob['sha']})
    print('blob', name, blob['sha'])

tree = api(f'repos/{owner}/git/trees', {'base_tree': base_tree, 'tree': blobs})
commit = api(f'repos/{owner}/git/commits', {
    'message': 'feat: add Cup2D HentaiPark site plugin', 'tree': tree['sha'], 'parents': [parent_sha]
})
api(f'repos/{owner}/git/refs/heads/main', {'sha': commit['sha'], 'force': False}, 'PATCH')
print('published', commit['sha'])
