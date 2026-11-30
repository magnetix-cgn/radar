import {mkdir, readFile, writeFile, copyFile, rm} from 'node:fs/promises';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const output = new URL('../.runtime/dist/',import.meta.url);
const commit = execFileSync('git',['rev-parse','HEAD'],{cwd:root,encoding:'utf8'}).trim();
const dirty = execFileSync('git',['status','--porcelain'],{cwd:root,encoding:'utf8'}).trim();
if (dirty) throw new Error('Build requires a clean committed checkout. Commit and verify changes first.');
await rm(output,{recursive:true,force:true});
await mkdir(output,{recursive:true});
const files = ['.htaccess','index.html','radar.css','radar.mjs','model.mjs','assets/brand-typography.css','assets/fonts/eventhacker-display-bold.woff2','assets/fonts/montserrat-variable.woff2','assets/fonts/montserrat-OFL.txt'];
await mkdir(new URL('assets/fonts/',output),{recursive:true});
for (const file of files) await copyFile(new URL(`../${file === '.htaccess' ? 'deploy/public.htaccess' : file}`,import.meta.url),new URL(file,output));
await writeFile(new URL('version.json',output),JSON.stringify({repository:'magnetix-cgn/radar',commit},null,2)+'\n');
const checksums = await Promise.all([...files,'version.json'].map(async file => `${createHash('sha256').update(await readFile(new URL(file,output))).digest('hex')}  ${file}\n`));
await writeFile(new URL('SHA256SUMS',output),checksums.join(''));
console.log(`Static release ${commit}: ${fileURLToPath(output)}`);
