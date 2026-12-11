(() => {
  const canvas = document.querySelector('#model');
  const view = document.querySelector('.stage');
  const gl = canvas.getContext('webgl', { antialias: true, alpha: true });
  const failure = document.querySelector('#failure');
  if (!gl) {
    failure.hidden = false;
    return;
  }
  const vertexSource = `
    attribute vec3 position, normal;
    attribute vec2 texcoord;
    uniform vec3 eye, right, up, toward;
    uniform vec2 lens, offset;
    varying vec3 world, surfaceNormal;
    varying vec2 decalUV;
    void main() {
      vec3 relative = position - eye;
      float depth = dot(relative, toward);
      world = position;
      surfaceNormal = normal;
      decalUV = texcoord;
      gl_Position = vec4(dot(relative, right) * lens.x + offset.x * depth,
        dot(relative, up) * lens.y + offset.y * depth,
        depth * 1.003 - 2.003, depth);
    }
  `;
  const fragmentSource = `
    precision highp float;
    uniform vec3 color, eye;
    uniform float metal, roughness, grain, grazing, repeats, normalStrength;
    uniform sampler2D engraving, microNormal, cableStamp;
    uniform float opacity, print, glassPass, host;
    varying vec3 world, surfaceNormal;
    varying vec2 decalUV;
    vec3 texturedNormal(vec3 n) {
      // Blend the grain in model space so it continues around the rolled edges.
      vec3 weight = pow(abs(n), vec3(6.));
      weight /= weight.x + weight.y + weight.z;
      vec3 p = world * repeats;
      vec2 x = texture2D(microNormal, p.yz + vec2(.31,.61)).rg * 2. - 1.;
      vec2 y = texture2D(microNormal, p.xz).rg * 2. - 1.;
      vec2 z = texture2D(microNormal, p.xy + vec2(.67,.19)).rg * 2. - 1.;
      vec3 slope = weight.x * vec3(0.,x) + weight.y * vec3(y.x,0.,y.y)
        + weight.z * vec3(z,0.);
      return normalize(n + (slope - n * dot(n, slope)) * normalStrength * grain);
    }
    float softbox(vec3 reflected, vec3 axis, vec2 halfSize) {
      vec3 direction = normalize(axis);
      vec3 across = normalize(cross(direction, vec3(0.,0.,1.)));
      vec3 tall = cross(across, direction);
      float facing = dot(reflected, direction);
      vec2 uv = abs(vec2(dot(reflected, across), dot(reflected, tall))) / max(.10, facing);
      float spread = .055 + roughness * roughness * 1.12;
      vec2 glow = 1. - smoothstep(halfSize - spread, halfSize + spread, uv);
      return glow.x * glow.y * smoothstep(.03,.37,facing);
    }
    void main() {
      vec3 shellNormal = normalize(surfaceNormal);
      vec3 n = grain > .0 ? texturedNormal(shellNormal) : shellNormal;
      vec3 v = normalize(eye - world);
      vec3 reflected = reflect(-v, n);
      float diffuse = .11 + .22 * max(0., dot(n, normalize(vec3(-.52,.75,.67))))
        + .17 * max(0., dot(n, normalize(vec3(.65,-.65,.38))));
      vec3 room = mix(vec3(.13,.139,.15), vec3(.26,.27,.28), smoothstep(-.96,.30,reflected.z));
      vec3 keyDirection = mix(vec3(.31,.85,-.43), vec3(.30,.87,-.25), grazing);
      vec3 key = vec3(1.03,1.01,.96) * softbox(reflected, keyDirection, vec2(.34,.46))
        * mix(.82,1.25,grazing);
      vec3 rim = vec3(.81,.86,.91) * softbox(reflected, vec3(-.32,-.84,-.33), vec2(.37,.63));
      vec3 edgeLight = vec3(.58,.61,.64) * softbox(reflected, vec3(-.69,.52,-.50), vec2(.16,.68));
      vec3 fill = vec3(.71,.75,.80) * softbox(reflected, vec3(.40,-.43,.80), vec2(.62,.40));
      vec3 bounce = vec3(.41,.40,.37) * softbox(reflected, vec3(-.57,.48,.66), vec2(.62,.52));
      vec3 environment = room * mix(1.,.66,grazing) + key + rim + edgeLight + fill + bounce;
      vec3 f0 = mix(vec3(.04),color,metal);
      vec3 fresnel = f0 + (1. - f0) * pow(1. - max(0.,dot(n,v)),5.);
      vec3 lit = color * diffuse * (1. - metal) + environment * fresnel;
      if (host > .5 && world.x < -10.1 && shellNormal.x < -.45 && grain > .5) {
        vec2 uv = vec2((14.5 - world.z) / 28.0, .5 + world.y / 5.2);
        if (all(greaterThan(uv, vec2(0.))) && all(lessThan(uv, vec2(1.)))) {
          lit *= 1. - texture2D(engraving, uv).a * .75;
        }
      }
      vec3 tone = lit / (.71 + lit);
      vec3 display = pow(max(tone, vec3(0.)), vec3(.4545));
      float alpha = 1.;
      if (print > .5) {
        display = color;
        alpha = texture2D(cableStamp, decalUV).a * .74;
      } else if (opacity < .99) {
        float oblique = pow(1. - abs(dot(n,v)), 3.2);
        float shine = clamp(max(environment.r, max(environment.g,environment.b)) - .24,0.,1.);
        float scattering = .42 + .23*opacity + .24*shine + .13*oblique;
        display = sqrt(color) * scattering + .17*vec3(shine);
        alpha = clamp(opacity + .24*oblique + .19*shine, .05, .92);
        if (glassPass < .5) alpha *= .28;
      }
      gl_FragColor = vec4(display, alpha);
    }
  `;
  function compile(type, source) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(shader));
    return shader;
  }
  function makeProgram() {
    const program = gl.createProgram();
    gl.attachShader(program, compile(gl.VERTEX_SHADER, vertexSource));
    gl.attachShader(program, compile(gl.FRAGMENT_SHADER, fragmentSource));
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(program));
    return program;
  }
  let program;
  try {
    program = makeProgram();
  } catch (error) {
    console.error(error);
    failure.hidden = false;
    return;
  }
  gl.useProgram(program);
  const uniforms = Object.fromEntries(
    ('eye right up toward lens offset color metal roughness grain grazing engraving microNormal ' +
      'repeats normalStrength cableStamp opacity print glassPass host').split(' ')
      .map(name => [name, gl.getUniformLocation(program, name)]),
  );
  const position = gl.getAttribLocation(program, 'position');
  const normal = gl.getAttribLocation(program, 'normal');
  const texcoord = gl.getAttribLocation(program, 'texcoord');
  gl.enableVertexAttribArray(position);
  gl.enableVertexAttribArray(normal);
  gl.enable(gl.DEPTH_TEST);
  gl.enable(gl.CULL_FACE);
  function upload({groups, materials}, components, host) {
    return Object.entries(groups).map(([key,points]) => {
      const buffer = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(points), gl.STATIC_DRAW);
      return {buffer, count:points.length/components, components, host, ...materials[key]};
    });
  }
  const dac = upload(buildDawnPro2(),6,true);
  const cable = upload(buildDawnCable(),8,false);
  const solidCable = cable.filter(surface => !surface.opacity && !surface.decal);
  const clearCable = cable.filter(surface => surface.opacity);
  const cableDecal = cable.find(surface => surface.decal);

  const texture = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, makeDawnEngraving());
  gl.generateMipmap(gl.TEXTURE_2D);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.uniform1i(uniforms.engraving, 0);
  gl.activeTexture(gl.TEXTURE1);
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, dawnFinish.size, dawnFinish.size, 0,
    gl.RGBA, gl.UNSIGNED_BYTE, dawnFinish.makeNormalPixels());
  gl.generateMipmap(gl.TEXTURE_2D);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.uniform1i(uniforms.microNormal, 1);
  gl.uniform1f(uniforms.repeats, dawnFinish.repeatsPerMillimetre);
  gl.uniform1f(uniforms.normalStrength, dawnFinish.normalStrength);
  gl.activeTexture(gl.TEXTURE2);
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
  gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,makeDawnCableStamp());
  gl.generateMipmap(gl.TEXTURE_2D);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);
  gl.uniform1i(uniforms.cableStamp,2);

  // yaw, pitch, roll, distance, target Z, vertical screen offset, target X, target Y
  const presets = {
    overview: [-.64, .52, -.39, 80, 0, 0],
    audio: [-.18, 1.13, -.07, 49, 11, .06],
    buttons: [1.10, -.15, .07, 76, -1, 0],
    usb: [.34, -1.18, -.08, 49, -11, -.06],
    back: [-2.64, .30, .13, 80, 0, 0],
    finish: [-.63, .28, -.39, 48, -2.8, 0],
    engraving: [-1.53, .09, -1.57, 37, 0, 0],
    cable: [-.28, .23, -.58, 144, -45, 0, 25, 4],
    plug: [.18, .82, -1.46, 40, -27, 0, 0, 0],
    plugFace: [-.06, 1.51, 0, 32, -20, 0, 0, 0],
    jacket: [.14, .28, -1.13, 62, -46, 0, 1, 0],
    connected: [-.37, .19, -.15, 195, -29, 0, 18, 0],
    connection: [-.33, .28, -1.19, 64, -20, 0, 0, 0],
  };
  const photos = {
    overview: ['68bbccb98ecf48604.jpg_e1080.webp', '50% 53%', '铝壳、开孔和侧边刻字'],
    audio: ['download.webp', '48% 50%', '3.5 mm 与 4.4 mm 耳机接口'],
    buttons: ['68bbccd2af4ab724.jpg_e1080.webp', '50% 51%', '侧键和面板开孔'],
    usb: ['68bbccd2af4ab724.jpg_e1080.webp', '50% 28%', 'USB-C 接口和侧键'],
    back: ['68bbccf5feee03474.jpg_e1080.webp', '50% 51%', '背面和端盖接缝'],
    finish: ['68bbccb98ecf48604.jpg_e1080.webp', '50% 57%', '迎光的铝壳表面和圆角'],
    engraving: ['dawnpro2-engraving-reference.webp', '50% 50%', '侧面刻字实拍'],
    cable: ['dawn-c2c-overview.webp','50% 50%','USB-C 至 USB-C 扁平短线'],
    plug: ['dawn-c2c-connector.jpg','62% 61%','插头磨砂外壳、印字与可见的金属件'],
    plugFace: ['dawn-c2c-end.webp','50% 50%','插头正面及塑料外壳的圆弧轮廓'],
    jacket: ['dawn-c2c-overview.webp','55% 50%','透明扁线和插头护套'],
    connected: ['dawn-c2c-connector.jpg','45% 62%','USB-C 公头接入破晓二式'],
    connection: ['dawn-c2c-connector.jpg','45% 62%','机身、插头外壳和线材的接合处'],
  };
  const image = document.querySelector('#reference');
  const reference = image.closest('figure');
  image.addEventListener('load', () => { reference.hidden = false; });
  image.addEventListener('error', () => { reference.hidden = true; });
  const caption = document.querySelector('#reference-caption');
  const viewButtons = [...document.querySelectorAll('[data-view]')];
  const sceneButtons = [...document.querySelectorAll('[data-scene]')];
  const panels = [...document.querySelectorAll('[data-views-for]')];
  const note = document.querySelector('#model-note');
  const dacNote = note.textContent;
  const sceneDefault = {dac:'overview', cable:'cable', connected:'connected'};
  const zoomOutput = document.querySelector('#zoom');
  const lightButton = document.querySelector('#light');
  let scene = 'dac';
  let state = [...presets.overview,0,0];
  let baseline = 80;
  let horizontalView = false;
  let animation = 0;
  const dragging = new Map();
  const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
  const rotate = (a, b, angle) => a.map((x, i) => x * Math.cos(angle) + b[i] * Math.sin(angle));
  const cross = ([a,b,c], [x,y,z]) => [b*z-c*y,c*x-a*z,a*y-b*x];
  function renderSurface(surface) {
    gl.bindBuffer(gl.ARRAY_BUFFER, surface.buffer);
    const stride = surface.components * 4;
    gl.vertexAttribPointer(position, 3, gl.FLOAT, false, stride, 0);
    gl.vertexAttribPointer(normal, 3, gl.FLOAT, false, stride, 12);
    if (surface.decal) {
      gl.enableVertexAttribArray(texcoord);
      gl.vertexAttribPointer(texcoord,2,gl.FLOAT,false,stride,24);
    } else {
      gl.disableVertexAttribArray(texcoord);
    }
    gl.uniform3fv(uniforms.color, surface.color);
    gl.uniform1f(uniforms.metal, surface.metal);
    gl.uniform1f(uniforms.roughness, surface.rough);
    gl.uniform1f(uniforms.grain, surface.grain ?? 0);
    gl.uniform1f(uniforms.opacity, surface.opacity ?? 1);
    gl.uniform1f(uniforms.print, Number(!!surface.decal));
    gl.uniform1f(uniforms.host, Number(surface.host));
    gl.drawArrays(gl.TRIANGLES, 0, surface.count);
  }
  function draw() {
    const {clientWidth: w, clientHeight: h} = canvas;
    if (!w || !h) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (canvas.width !== Math.round(w*dpr) || canvas.height !== Math.round(h*dpr)) {
      canvas.width = Math.round(w*dpr);
      canvas.height = Math.round(h*dpr);
    }
    const [yaw, pitch, roll, distance, height, offset, centerX, centerY] = state;
    const direction = [Math.sin(yaw)*Math.cos(pitch), Math.cos(yaw)*Math.cos(pitch), Math.sin(pitch)];
    const right = [-Math.cos(yaw), Math.sin(yaw), 0];
    const up = cross(direction, right);
    const center = [centerX,centerY,height];
    const eye = direction.map((v, i) => v * distance + center[i]);
    const fov = 2.72 * Math.min(1, w / h * (horizontalView ? .64 : 1.19));
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.uniform3fv(uniforms.eye, eye);
    gl.uniform3fv(uniforms.right, rotate(right, up, roll));
    gl.uniform3fv(uniforms.up, rotate(up, right, -roll));
    gl.uniform3fv(uniforms.toward, direction.map(v => -v));
    gl.uniform2f(uniforms.lens, fov * h / w, fov);
    gl.uniform2f(uniforms.offset, 0, offset);
    gl.uniform1f(uniforms.grazing, Number(view.dataset.light === 'light'));
    if (scene !== 'cable') dac.forEach(renderSurface);
    if (scene !== 'dac') {
      solidCable.forEach(renderSurface);
      gl.enable(gl.BLEND);
      gl.blendFuncSeparate(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA,gl.ONE,gl.ONE_MINUS_SRC_ALPHA);
      gl.depthMask(false);
      gl.cullFace(gl.FRONT);
      gl.uniform1f(uniforms.glassPass,0);
      clearCable.forEach(renderSurface);
      gl.cullFace(gl.BACK);
      gl.uniform1f(uniforms.glassPass,1);
      clearCable.forEach(renderSurface);
      renderSurface(cableDecal);
      gl.depthMask(true);
      gl.disable(gl.BLEND);
    }
    zoomOutput.textContent = Math.round(baseline / distance * 100) + '%';
  }
  function setScene(name) {
    scene = name;
    panels.forEach(panel => { panel.hidden = panel.dataset.viewsFor !== scene; });
    sceneButtons.forEach(button => button.setAttribute('aria-pressed',String(button.dataset.scene === scene)));
    note.textContent = scene === 'dac' ? dacNote : '线长、护套尺寸与壳内可见细节依据照片估计';
    canvas.setAttribute('aria-label',({dac:'破晓二式机身',cable:'USB-C 至 USB-C 数据线',connected:'破晓二式与已连接的数据线'})[scene]
      + '，方向键旋转，加减键缩放，Home 重置');
    setView(sceneDefault[name],false);
  }
  function setView(name, animate) {
    const next = Array.from({length:8},(_,i)=>presets[name][i] ?? 0);
    next[0] = state[0] + Math.atan2(Math.sin(next[0] - state[0]), Math.cos(next[0] - state[0]));
    const [file, crop, description] = photos[name];
    const nextReference = '素材/' + file;
    if (image.getAttribute('src') !== nextReference) {
      reference.hidden = true;
      image.src = nextReference;
    }
    image.style.objectPosition = crop;
    image.toggleAttribute('data-engraving', name === 'engraving');
    image.alt = description;
    caption.textContent = description;
    baseline = next[3];
    horizontalView = ['engraving','plug','jacket','connection'].includes(name);
    if (name === 'finish') setLight(true);
    viewButtons.forEach(button => button.setAttribute('aria-pressed', String(button.dataset.view === name)));
    cancelAnimationFrame(animation);
    if (!animate || matchMedia('(prefers-reduced-motion: reduce)').matches) {
      state = next;
      draw();
      return;
    }
    const initial = [...state], start = performance.now();
    function transition(now) {
      const elapsed = clamp((now - start) / 360, 0, 1);
      const t = 1 - (1 - elapsed) ** 3;
      state = initial.map((value, i) => value + (next[i] - value) * t);
      draw();
      if (elapsed < 1) animation = requestAnimationFrame(transition);
    }
    animation = requestAnimationFrame(transition);
  }
  function zoom(factor) {
    state[3] = clamp(state[3] * factor, scene === 'dac' ? 27 : 19, scene === 'dac' ? 155 : 355);
    draw();
  }
  function orbit(dx, dy) {
    state[0] -= dx * .009;
    state[1] = clamp(state[1] + dy * .009, -1.52, 1.52);
    draw();
  }
  canvas.addEventListener('pointerdown', e => {
    if (e.button !== 0) return;
    canvas.focus({ preventScroll: true });
    canvas.setPointerCapture(e.pointerId);
    cancelAnimationFrame(animation);
    dragging.set(e.pointerId, [e.clientX, e.clientY]);
    canvas.classList.add('dragging');
  });
  canvas.addEventListener('pointermove', e => {
    const old = dragging.get(e.pointerId);
    if (!old) return;
    const next = [e.clientX, e.clientY];
    dragging.set(e.pointerId, next);
    if (dragging.size === 1) orbit(next[0] - old[0], next[1] - old[1]);
    if (dragging.size === 2) {
      const other = [...dragging].find(([id]) => id !== e.pointerId)[1];
      const distance = Math.hypot(other[0] - next[0], other[1] - next[1]);
      if (distance > 5) zoom(Math.hypot(other[0] - old[0], other[1] - old[1]) / distance);
    }
  });
  function release(e) {
    dragging.delete(e.pointerId);
    if (!dragging.size) canvas.classList.remove('dragging');
  }
  for (const event of ['pointerup', 'pointercancel', 'lostpointercapture']) canvas.addEventListener(event, release);
  canvas.addEventListener('wheel', e => {
    e.preventDefault();
    cancelAnimationFrame(animation);
    zoom(Math.exp(clamp(e.deltaY * (e.deltaMode ? 22 : 1), -220, 220) * .0014));
  }, { passive: false });
  canvas.addEventListener('keydown', e => {
    const arrows = { ArrowLeft: [-18, 0], ArrowRight: [18, 0], ArrowUp: [0, -18], ArrowDown: [0, 18] };
    if (!arrows[e.key] && !['+', '=', '-', 'Home'].includes(e.key)) return;
    e.preventDefault();
    cancelAnimationFrame(animation);
    if (arrows[e.key]) orbit(...arrows[e.key]);
    else if (e.key === 'Home') setView(sceneDefault[scene], true);
    else zoom(e.key === '-' ? 1.12 : .89);
  });
  viewButtons.forEach(button => button.addEventListener('click', () => setView(button.dataset.view, true)));
  sceneButtons.forEach(button => button.addEventListener('click', () => setScene(button.dataset.scene)));
  document.querySelector('#reset').addEventListener('click', () => setView(sceneDefault[scene], true));
  document.querySelectorAll('[data-zoom]').forEach(button => button.addEventListener('click', () => {
    cancelAnimationFrame(animation);
    zoom(Number(button.dataset.zoom));
  }));
  function setLight(light) {
    view.dataset.light = light ? 'light' : 'dark';
    lightButton.setAttribute('aria-pressed', String(light));
  }
  lightButton.addEventListener('click', () => {
    setLight(view.dataset.light !== 'light');
    draw();
  });
  new ResizeObserver(draw).observe(canvas);
  const startScene = location.hash.slice(1);
  setScene(Object.hasOwn(sceneDefault,startScene) ? startScene : 'dac');
})();
