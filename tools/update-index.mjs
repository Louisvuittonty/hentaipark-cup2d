#!/usr/bin/env node
// 按插件脚本的注册信息重写 index.json，并写入脚本 UTF-8 原文的 SHA-256。
// 用法：node tools/update-index.mjs
import {createHash} from 'node:crypto';
import {readFileSync, writeFileSync} from 'node:fs';
import vm from 'node:vm';

const root = new URL('../', import.meta.url);
const files = ['cup2d.js'];
const sources = files.map(file => {
  const code = readFileSync(new URL(file, root), 'utf8');
  let def = null;
  const Park = {
    register(value) { def = value; this.__pending = value; return value; },
    enableUpdateSubscriptions(value) { return value; },
  };
  vm.runInNewContext(code, {Park}, {filename: file, timeout: 1000});
  if (!def || `${def.key}.js` !== file) throw new Error(`${file} 没有注册与文件名一致的 key`);
  for (const field of ['version', 'minAppVersion']) {
    if (!/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(def[field])) throw new Error(`${file} 的 ${field} 无效`);
  }
  return {
    key: def.key, name: def.name, version: def.version, minAppVersion: def.minAppVersion,
    type: def.type, category: def.category, description: def.description,
    file, sha256: createHash('sha256').update(code, 'utf8').digest('hex'), apiVersion: 2,
  };
});
const index = {name: 'Cup2D 站点仓库', apiVersion: 2, sources};
writeFileSync(new URL('index.json', root), JSON.stringify(index, null, 2) + '\n');
for (const s of sources) console.log(`${s.key} ${s.version} ${s.sha256}`);
