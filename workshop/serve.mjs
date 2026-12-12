import http from 'node:http';
import {readFile} from 'node:fs/promises';
const port=18787;
const paths=new Map([['/',['index.html','text/html; charset=utf-8']],['/index.html',['index.html','text/html; charset=utf-8']],['/app.js',['app.js','text/javascript; charset=utf-8']],['/style.css',['style.css','text/css; charset=utf-8']]]);
const csp="default-src 'none'; script-src 'self'; style-src 'self'; img-src data:; connect-src https://xekbzeeiohkuboxveezn.supabase.co; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";
http.createServer(async(req,res)=>{
 res.setHeader('Cache-Control','no-store');res.setHeader('Content-Security-Policy',csp);res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Referrer-Policy','no-referrer');
 if(req.headers.host!=='127.0.0.1:'+port||req.method!=='GET'||!paths.has(req.url)){res.writeHead(404);res.end();return;}
 try{const [file,type]=paths.get(req.url);const bytes=await readFile(new URL(file,import.meta.url));res.setHeader('Content-Type',type);res.end(bytes);}catch{res.writeHead(500);res.end('File unavailable');}
}).listen(port,'127.0.0.1',()=>console.log('GNOME CHEF Workshop: http://127.0.0.1:'+port));
