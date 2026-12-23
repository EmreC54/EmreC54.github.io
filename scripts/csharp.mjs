// Garage — C# Laboratuvarı'nı derler: csharp/ → assets/csharp/ (.NET 10 SDK ister, GitHub Actions'ta kuruluyor)
//   node scripts/csharp.mjs          → testleri çalıştır, derle, assets/csharp/ klasörünü baştan yaz
//   node scripts/csharp.mjs --test   → yalnız testler
// Çıktı depoya girmez (.gitignore). Yayında ve PR kontrolünde kaynaktan derlenir; kaynak değişmediyse Actions önbelleğinden gelir.
// assets/csharp/bilgi.json sürümü, dosyaları, boyutları ve içeriğin özetini tutar. build.mjs yayındaki klasörü bu özetle
// adlandırır: tarayıcı eski sürümün dosyasını yenisiyle karıştıramaz.
import { readFileSync, writeFileSync, existsSync, mkdirSync, rmSync, cpSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { gzipSync } from 'node:zlib';
import { spawnSync } from 'node:child_process';

const CIKTI = 'assets/csharp', YAYIN = 'csharp/.yayin';
const dur = (m) => { console.error('HATA:  ' + m); process.exit(1); };
const dotnet = (args, stdio = 'inherit') => {   // csharp/ içinden çalışır: SDK sürümünü oradaki global.json seçer
  const r = spawnSync('dotnet', args, { cwd: 'csharp', stdio, encoding: 'utf8', env: { ...process.env, DOTNET_NOLOGO: '1', DOTNET_CLI_TELEMETRY_OPTOUT: '1', DOTNET_CLI_UI_LANGUAGE: 'en' } });
  if (r.error) dur(r.error.code === 'ENOENT' ? '.NET SDK bulunamadı. Kurulum: https://dotnet.microsoft.com/download (10.0)' : r.error.message);
  if (r.status !== 0) dur('dotnet ' + args.slice(0, 2).join(' ') + ' başarısız (çıkış kodu ' + r.status + ')');
  return r.stdout || '';
};

// 1. Deneylerin çekirdeği: testler (tarayıcı gerekmez)
dotnet(['run', '--project', 'test', '-c', 'Release']);
if (process.argv.includes('--test')) process.exit(0);

// 2. Bellek deneyinin bu makinedeki sayıları: sayfada tarayıcının ölçtüğünün yanında görünür
dotnet(['run', '--project', 'test', '-c', 'Release', '--', '--olc', 'app/ServerNumbers.g.cs']);

// 3. WebAssembly derlemesi. "dotnet workload install wasm-tools" yapılmışsa daha küçük çıkar (csproj'daki Kucult)
const kucult = /^\s*wasm-tools\s/m.test(dotnet(['workload', 'list'], 'pipe'));
if (!kucult) console.log('uyarı: wasm-tools iş yükü kurulu değil; çıktı çalışır ama yaklaşık 0,7 MB daha büyük olur');
rmSync(YAYIN, { recursive: true, force: true });
dotnet(['publish', 'app', '-c', 'Release', '-o', '.yayin', '-p:Kucult=' + kucult]);

// 4. Tarayıcının indireceği dosyalar
const kaynak = join(YAYIN, 'wwwroot/_framework');
if (!existsSync(join(kaynak, 'blazor.webassembly.js')) || !existsSync(join(kaynak, 'dotnet.js'))) dur(kaynak + ' beklenen dosyaları içermiyor');
rmSync(CIKTI, { recursive: true, force: true });
mkdirSync(CIKTI, { recursive: true });
cpSync(kaynak, join(CIKTI, '_framework'), { recursive: true, filter: (f) => !/\.(br|gz|map|symbols|pdb)$/.test(f) });

const ozet = createHash('sha256'), dosyalar = [];
for (const ad of readdirSync(join(CIKTI, '_framework')).sort()) {
  const icerik = readFileSync(join(CIKTI, '_framework', ad));
  ozet.update(ad).update(icerik);
  dosyalar.push({ ad, ham: icerik.length, gz: gzipSync(icerik).length });
}
const surum = dotnet(['msbuild', 'app', '-getProperty:BundledNETCoreAppPackageVersion'], 'pipe').trim();
const topla = (k) => dosyalar.reduce((n, d) => n + d[k], 0);
const bilgi = { ozet: ozet.digest('hex').slice(0, 12), surum, ham: topla('ham'), gz: topla('gz'), dosyalar };
writeFileSync(join(CIKTI, 'bilgi.json'), JSON.stringify(bilgi) + '\n');
rmSync(YAYIN, { recursive: true, force: true });
console.log(`✓ assets/csharp/ hazır: .NET ${surum}, ${dosyalar.length} dosya, ${(bilgi.gz / 1e6).toFixed(2)} MB (gz), özet ${bilgi.ozet}`);
