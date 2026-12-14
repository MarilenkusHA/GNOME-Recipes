<?php
// Compatible with PHP 5.6 CLI. Never use extractTo() on an incoming archive.
function fail($message) { fwrite(STDERR, $message."\n"); exit(1); }
if (PHP_SAPI !== 'cli' || $argc !== 3) fail('CLI only');
$zip = new ZipArchive();
if ($zip->open($argv[1]) !== true) fail('Invalid ZIP');
$dest = $argv[2];
if (!is_dir($dest) || is_link($dest) || $zip->numFiles > 10000) fail('Invalid destination or file count');
$seen = array(); $total = 0;
for ($i=0; $i<$zip->numFiles; $i++) {
    $s = $zip->statIndex($i);
    if ($s === false) fail('Invalid ZIP entry');
    $name = $s['name'];
    // Package writer only emits file entries, never directories.
    if (!preg_match('~\\A(?:index\\.html|build\\.json|robots\\.txt|GNOME-Recipes/(?:[A-Za-z0-9_-]+/)*[A-Za-z0-9_-]+\\.(?:html|json|js|css|webmanifest|png|webp|jpg|jpeg|svg|ttf|woff|woff2|mp3|txt))\\z~D', $name)) fail('Rejected entry: '.$name);
    if (isset($seen[$name]) || $s['size'] < 0 || $s['size'] > 67108864) fail('Duplicate or oversized entry');
    $seen[$name] = true; $total += $s['size'];
    if ($total > 536870912) fail('Expanded size limit');
    $out = $dest.'/'.$name;
    $dir = dirname($out);
    if (!is_dir($dir) && !mkdir($dir, 0755, true)) fail('Cannot create directory');
    $in = $zip->getStream($name);
    if (!$in) fail('Cannot read entry');
    $file = fopen($out, 'xb');
    if (!$file) fail('Cannot create file');
    $n = stream_copy_to_stream($in, $file, $s['size']+1);
    fclose($in); fclose($file);
    if ($n !== $s['size']) fail('Unexpected size');
    chmod($out, 0644);
}
$zip->close();
foreach (array('index.html','build.json','robots.txt','GNOME-Recipes/data.json','GNOME-Recipes/chef/index.html','GNOME-Recipes/chef/chef.js','GNOME-Recipes/chef/sw.js','GNOME-Recipes/chef/manifest.webmanifest') as $required) {
    if (!isset($seen[$required])) fail('Missing: '.$required);
}
$meta = json_decode(file_get_contents($dest.'/build.json'), true);
if (!is_array($meta) || !isset($meta['test'], $meta['production_api_enabled'], $meta['branch'], $meta['sha']) ||
    $meta['test'] !== true || $meta['production_api_enabled'] !== false || $meta['branch'] !== 'feature/chef-pwa-parity' ||
    !preg_match('/\\A[0-9a-f]{40}\\z/D', $meta['sha'])) fail('Only isolated TEST packages accepted');
$js = file_get_contents($dest.'/GNOME-Recipes/chef/chef.js');
if (preg_match('~https?://[^\x22\x27\\s]*supabase\\.co|sb_publishable_|sb_secret_~i', $js)) fail('Production API forbidden');
echo 'Validated isolated TEST package '.$meta['sha']."\n";
