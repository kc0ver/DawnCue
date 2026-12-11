// Render the existing WebGL model into frames for the native tray app's video.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { pathToFileURL } = require('node:url');

const app = __dirname;
const model = path.dirname(app);
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'dawn-card-render-'));
const pageFile = path.join(app, '.render-turntable.html');
const framesFile = path.join(app, '.turntable-frames.json');
const fps = 30;
const count = 18 * fps;
const width = 544;
const height = 410;
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
const source = fs.readFileSync(path.join(model,'dawnpro2-viewer.js'),'utf8');
const marker = '  new ResizeObserver(draw).observe(canvas);';
if (!source.includes(marker)) throw Error('Viewer export anchor has moved');
const camera = /    const direction = \[[^\n]+\];\r?\n    const right = \[[^\n]+\];/;
const field = /    const fov = 2\.72 \* Math\.min\(.*?\);/;
if (!camera.test(source) || !field.test(source)) throw Error('Viewer camera layout has changed');
const renderer = source.replace(camera, `    const direction = [-Math.cos(yaw)*Math.cos(pitch), -Math.sin(pitch), -Math.sin(yaw)*Math.cos(pitch)];
    const right = [Math.sin(yaw), 0, -Math.cos(yaw)];`)
  .replace(field, '    const fov = 3.61;')
  .replace(marker, `
  window.renderTurntable = frame => {
    state = [frame * 2 * Math.PI / ${count}, .19, 0, 76, 0, 0, 0, 0];
    draw();
    return canvas.toDataURL('image/png').split(',')[1];
  };
`);
const htmlFile = fs.readdirSync(model).find(name => name.endsWith('.html'));
const template = fs.readFileSync(path.join(model,htmlFile),'utf8');
const html = template
  .replace('<head>', '<head><base href="../">')
  .replace('<script defer src="dawnpro2-viewer.js"></script>', '')
  .replace('</head>', '<style>#model{width:' + width + 'px;height:' + height + 'px}</style></head>')
  .replace('</body>', '<script>' + renderer + '</script></body>');
// Defer the export script until the three model dependencies have run.
fs.writeFileSync(pageFile, html.replace('<script>' + renderer + '</script>',
  '<script>document.addEventListener("DOMContentLoaded",()=>{' + renderer + '});</script>'));
const url = pathToFileURL(pageFile).href;
const edge = process.env.DAWN_EDGE || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const proc = spawn(edge, [
  '--headless=new','--no-first-run','--disable-background-networking','--remote-debugging-port=0',
  '--enable-unsafe-swiftshader','--use-angle=swiftshader','--user-data-dir='+profile,url,
], {stdio:'ignore',windowsHide:true});
let ws;

async function main() {
  const portFile = path.join(profile, 'DevToolsActivePort');
  for (let i=0; i<100 && !fs.existsSync(portFile); i++) await pause(80);
  const [port] = fs.readFileSync(portFile,'utf8').trim().split(/\r?\n/);
  let tab;
  for (let i=0; i<100 && !tab; i++) {
    const tabs = await (await fetch('http://127.0.0.1:'+port+'/json/list')).json();
    tab = tabs.find(entry=>entry.url===url);
    if (!tab) await pause(80);
  }
  if (!tab) throw Error('Turntable renderer did not open');
  ws = new WebSocket(tab.webSocketDebuggerUrl);
  await new Promise((resolve,reject)=>{ws.onopen=resolve;ws.onerror=reject;});
  let sequence=0;
  const pending=new Map();
  ws.onmessage=({data})=>{
    const message=JSON.parse(data);
    const resolve=pending.get(message.id);
    if (resolve) { pending.delete(message.id); resolve(message.result); }
  };
  function evaluate(expression) {
    return new Promise(resolve=>{
      pending.set(++sequence,resolve);
      ws.send(JSON.stringify({id:sequence,method:'Runtime.evaluate',params:{expression,returnByValue:true}}));
    }).then(value=>{
      if (value.exceptionDetails) throw Error(value.exceptionDetails.exception.description);
      return value.result.value;
    });
  }
  for (let i=0; i<40 && !await evaluate('typeof renderTurntable === "function"'); i++) await pause(80);
  const frames=[];
  for (let i=0; i<count; i++) frames.push(await evaluate('renderTurntable('+i+')'));
  fs.writeFileSync(framesFile, JSON.stringify({width,height,fps,frames}));
  console.log('Rendered '+frames.length+' transparent frames');
}

main().catch(error=>{console.error(error);process.exitCode=1;}).finally(()=>{
  ws?.close(); proc.kill();
  fs.rmSync(pageFile,{force:true});
});
