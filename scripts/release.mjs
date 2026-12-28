// A regular checkout needs no build. This packages the same public files
// for static hosts and for players who want to open one file offline.
import { createHash } from 'node:crypto';
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { assets } from '../server.mjs';
import { zip } from './zip.mjs';

const root = fileURLToPath(new URL('../',import.meta.url));
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const read = file => readFile(join(root,file));
const text = file => file.toString('utf8');
const data = (mime, file) => 'data:'+mime+';base64,'+file.toString('base64');

export async function collect() {
  const files = new Map();
  for (const path of assets.keys()) {
    const name = path==='/' ? 'index.html' : path.slice(1);
    if (!/^[\w.-]+$/.test(name)) throw new Error('Invalid public path '+path);
    files.set(name,await read('public/'+name));
  }
  return files;
}

export function standalone(files) {
  // Keep the module graph intact, including shared imports. Raw data URLs
  // have no directory, so give each module a name using an import map.
  const imports = {};
  for (const [name,bytes] of files) {
    if (!name.endsWith('.mjs')) continue;
    const source = text(bytes).replace(/(\bfrom\s+['"])\.\/([\w.-]+\.mjs)(?=['"])/g, (_,prefix,dep) => {
      if (!files.has(dep)) throw new Error(name+' needs '+dep);
      return prefix+'game/'+dep;
    });
    imports['game/'+name] = data('text/javascript',Buffer.from(source));
  }
  const entry = [];
  let html = text(files.get('index.html'))
    .replace(/<link rel="stylesheet" href="\.\/([\w.-]+)">/g,
      (_,name) => '<style>\n'+text(files.get(name))+'</style>')
    .replace(/<script type="module" src="\.\/([\w.-]+)"><\/script>/g, (_,name) => {
      if (!imports['game/'+name]) throw new Error('Unknown entry '+name);
      entry.push('import "game/'+name+'";');
      return '';
    })
    .replace(/(src|href)="\.\/([\w.-]+)"/g, (_,attr,name) =>
      attr+'="'+data(assets.get('/'+name),files.get(name))+'"');
  if (!entry.length) throw new Error('Missing game modules');
  const scripts = [
    '<script type="importmap">'+JSON.stringify({imports})+'</script>',
    ...['heads.jpg','lettering.png','sunset.bin.gz','rig.json'].map(name => {
      const file = files.get(name);
      const content = name==='rig.json' ? text(file).replaceAll('<','\\u003c') : file.toString('base64');
      return '<script type="application/octet-stream" id="packed-'+name+'">'+content+'</script>';
    }),
    '<script type="module">'+entry.join('\n')+'</script>',
  ];
  html = html.replace('</body>', () => scripts.join('\n')+'\n</body>');
  return Buffer.from(html);
}

export async function build(destination) {
  const {version} = JSON.parse(await read('package.json'));
  if (!/^\d+\.\d+\.\d+$/.test(version)) throw new Error('Invalid release version');
  const files = await collect();
  const out = destination ?? join(root,'output','v'+version);
  const site = join(out,'site');
  await mkdir(site,{recursive:true});
  // Refuse to ship leftovers or follow links in a reused staging folder.
  for (const item of await readdir(site,{withFileTypes:true})) {
    if (!item.isFile() || !files.has(item.name)) throw new Error('Unexpected site entry '+item.name);
  }
  const html = text(files.get('index.html'));
  if (!html.includes('name="application-version" content="'+version+'"')) throw new Error('Version mismatch');
  const identity = sha([...files].map(([name,value])=>sha(value)+'  '+name+'\n').sort().join(''));
  const stamp = '<meta name="next-read-build" content="'+identity+'">';
  files.set('index.html',Buffer.from(html.replace('</head>','  '+stamp+'\n</head>')));
  const offline = standalone(files);
  const base = 'next-read-'+version;
  const guide = await read('docs/PLAY.txt');
  const archive = zip(new Map([['Next Read.html',offline],['How to play.txt',guide]]));
  const downloads = new Map([[base+'.html',offline],[base+'.zip',archive]]);
  for (const [name,value] of files) await writeFile(join(site,name),value);
  for (const [name,value] of downloads) await writeFile(join(out,name),value);
  const checksums = [...downloads].map(([name,value]) => sha(value)+'  '+name+'\n').join('');
  await writeFile(join(out,'SHA256SUMS'),checksums);
  return {version, identity, checksums, site, out};
}

if (process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  const {version,identity,checksums} = await build();
  console.log('Next Read v'+version+' in output/v'+version+'\nWeb build '+identity+'\n'+checksums);
}
