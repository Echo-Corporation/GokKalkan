import { build } from 'esbuild';
import { readFileSync, writeFileSync } from 'node:fs';

const KEYS = `<dl class="keys">${[
  ['Fare / ok tuşları', 'Uçağı yönlendir'], ['W / S', 'Gazı artır / azalt'], ['Shift', 'Art yakıcı'], ['A / D', 'Elle yatış'], ['Q / E', 'Lövyeyi çek / it (takla)'],
  ['Sol tık / Boşluk', 'Top ateşi'], ['Sağ tık / F', 'Füze (kilit gerekir)'], ['R', 'Isı fişeği'], ['T / Tab', 'Hedef değiştir'],
  ['C', 'Kamera'], ['V', 'Arkaya bak'], ['G', 'KIZILELMA çağır (KAAN)'], ['H', 'Termal kamera (insansızlar)'], ['Taarruz modu', 'Fare nişan, sol tık MAM, sağ tık bomba, tekerlek yakınlaştır, T takip, A / D tur çapı'], ['M', 'Ses'], ['P / Esc', 'Duraklat'],
].map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('')}</dl>`;

const out = await build({ entryPoints: ['src/main.js'], bundle: true, minify: true, format: 'iife', target: 'es2022', charset: 'utf8', write: false, loader: { '.MP3': 'binary', '.mp3': 'binary' } });
// Tek dosya: ES modülü olmadığı için çift tıklayınca file:// üzerinden de açılır
const js = out.outputFiles[0].text.replaceAll('</script', '<\\/script');
const html = readFileSync('src/index.html', 'utf8').replaceAll('KEYS', () => KEYS).replace('SCRIPT', () => js);
writeFileSync('Gokkalkan.html', html);
console.log(`Gokkalkan.html ${(html.length / 1024).toFixed(0)} KB`);
