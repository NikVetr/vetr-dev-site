/* RP3D — small dependency-free WebGL viewer for the RP sculpture study.
 * Coordinates and dimensions are millimetres: x right, y up, z toward viewer.
 * No network requests. Authored for this model; no third-party runtime needed.
 */
(function (global) {
  'use strict';
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const norm = (a) => {
    const l = Math.hypot(...a) || 1;
    return a.map((v) => v / l);
  };
  const identity = () => new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
  function perspective(fov, aspect, near, far) {
    const f = 1 / Math.tan(fov / 2),
      nf = 1 / (near - far);
    return new Float32Array([
      f / aspect,
      0,
      0,
      0,
      0,
      f,
      0,
      0,
      0,
      0,
      (far + near) * nf,
      -1,
      0,
      0,
      2 * far * near * nf,
      0,
    ]);
  }
  function ortho(l, r, b, t, n, f) {
    return new Float32Array([
      2 / (r - l),
      0,
      0,
      0,
      0,
      2 / (t - b),
      0,
      0,
      0,
      0,
      -2 / (f - n),
      0,
      -(r + l) / (r - l),
      -(t + b) / (t - b),
      -(f + n) / (f - n),
      1,
    ]);
  }
  function lookAt(eye, target, up) {
    const z = norm(sub(eye, target)),
      x = norm(cross(up, z)),
      y = cross(z, x);
    return new Float32Array([
      x[0],
      y[0],
      z[0],
      0,
      x[1],
      y[1],
      z[1],
      0,
      x[2],
      y[2],
      z[2],
      0,
      -dot(x, eye),
      -dot(y, eye),
      -dot(z, eye),
      1,
    ]);
  }
  function faceNormals(positions) {
    const n = new Float32Array(positions.length);
    for (let i = 0; i < positions.length; i += 9) {
      const a = [positions[i], positions[i + 1], positions[i + 2]],
        b = [positions[i + 3], positions[i + 4], positions[i + 5]],
        c = [positions[i + 6], positions[i + 7], positions[i + 8]];
      const nn = norm(cross(sub(b, a), sub(c, a)));
      n.set(nn, i);
      n.set(nn, i + 3);
      n.set(nn, i + 6);
    }
    return n;
  }
  function makeShader(gl, type, source) {
    const s = gl.createShader(type);
    gl.shaderSource(s, source);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
      const e = gl.getShaderInfoLog(s);
      gl.deleteShader(s);
      throw new Error(e);
    }
    return s;
  }
  const VS = `
    precision highp float;
    attribute vec3 aPosition;
    attribute vec3 aNormal;
    attribute vec2 aUV;
    uniform mat4 uProjection;
    uniform mat4 uView;
    uniform mat4 uModel;
    uniform vec3 uOffset;
    varying vec3 vWorld;
    varying vec3 vLocal;
    varying vec3 vNormal;
    varying vec2 vUV;
    void main(){
      vec4 p=uModel*vec4(aPosition,1.0);p.xyz+=uOffset;
      vWorld=p.xyz;vLocal=aPosition;vNormal=mat3(uModel)*aNormal;vUV=aUV;
      gl_Position=uProjection*uView*p;
    }
  `;
  const FS = `
    precision highp float;
    uniform vec3 uColor;
    uniform vec3 uEye;
    uniform vec3 uGrain;
    uniform float uKind;
    uniform float uOpacity;
    uniform float uVariation;
    uniform float uGrainScale;
    uniform float uRoughness;
    uniform float uUseTex;
    uniform sampler2D uTexture;
    uniform float uExposure;
    uniform float uLighting;
    uniform vec3 uShadowCenter;
    uniform vec3 uShadowExtent;
    uniform float uShadowStrength;
    varying vec3 vWorld;
    varying vec3 vLocal;
    varying vec3 vNormal;
    varying vec2 vUV;
    float hash(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453123); }
    float noise(vec2 p){
      vec2 i=floor(p),f=fract(p);f=f*f*(3.0-2.0*f);
      return mix(mix(hash(i),hash(i+vec2(1.,0.)),f.x),mix(hash(i+vec2(0.,1.)),hash(i+vec2(1.,1.)),f.x),f.y);
    }
    void main(){
      vec3 n=normalize(vNormal);
      if(!gl_FrontFacing)n=-n;
      vec3 color=uColor;
      float alpha=uOpacity;
      // A studio floor with an approximate soft contact shadow, not a ray-traced shadow.
      if(uKind>2.5&&uKind<3.5){
        // The floor has no visible underside. With an orthographic camera,
        // parallel rays along the bottom of the viewport can start below it
        // even while the camera center is above it. Rendering both sides then
        // hides real parts behind a horizontal white band when orbiting up.
        if(!gl_FrontFacing)discard;
        vec2 q=(vWorld.xz-uShadowCenter.xz)/max(uShadowExtent.xz,vec2(1.));
        float soft=exp(-dot(q,q)*1.5);
        float close=exp(-dot(q,q)*4.4);
        gl_FragColor=vec4(color*(1.-uShadowStrength*(.68*soft+.32*close)),alpha);
        return;
      }
      if(uUseTex>0.5){vec4 t=texture2D(uTexture,vUV);color*=t.rgb;alpha*=t.a;if(alpha<0.01)discard;}
      if(uKind<0.5){
        vec3 g=normalize(uGrain);
        vec3 b=normalize(cross(g,abs(g.y)<.9?vec3(0.,1.,0.):vec3(0.,0.,1.)));
        vec3 c=cross(g,b);
        float along=dot(vLocal,g)*uGrainScale;
        float across=(dot(vLocal,b)*.74+dot(vLocal,c)*.82)*uGrainScale;
        float wander=noise(vec2(along*.018,across*.060))*5.0+noise(vec2(along*.035,across*.20))*1.1;
        float ring=sin(across*.64+wander+sin(along*.025)*.5);
        float latewood=pow(.5+.5*ring,14.);
        float fine=noise(vec2(along*.15,across*5.));
        float cloud=noise(vec2(along*.025,across*.10));
        float value=1.0+uVariation*((cloud-.5)*.13-latewood*.14+(fine-.5)*.045);
        color*=value;
      } else if(uKind<1.5){
        float brushed=noise(vec2(vLocal.x*.11,vLocal.y*17.+vLocal.z*11.));
        color*=.96+.065*brushed;
      } else if(uKind>3.5){
        float soot=noise(vLocal.xy*2.7+vLocal.z*.7);
        float scan=sin((vLocal.x+vLocal.y+vLocal.z)*14.);
        color*=.92+.16*soot+.025*scan;
      }
      vec3 l1=normalize(vec3(-.55,.95,.85));
      vec3 l2=normalize(vec3(.9,.55,-.65));
      float d1=max(0.,dot(n,l1)),d2=max(0.,dot(n,l2));
      float hemisphere=.15+.13*(n.y*.5+.5);
      vec3 keyColor=vec3(.44,.425,.40),fillColor=vec3(.18,.205,.235);
      float ambient=.31;
      if(uLighting>1.5){keyColor=vec3(.56,.57,.60);fillColor=vec3(.18,.21,.28);ambient=.25;}
      else if(uLighting>.5){keyColor=vec3(.54,.44,.33);fillColor=vec3(.18,.18,.20);ambient=.29;}
      vec3 illumination=vec3(ambient+hemisphere)+keyColor*d1+fillColor*d2;
      vec3 eye=normalize(uEye-vWorld);
      float rough=clamp(uRoughness,.08,1.);
      float spec=pow(max(0.,dot(n,normalize(l1+eye))),mix(100.,8.,rough));
      vec3 result=color*illumination;
      if(uKind>.5&&uKind<1.5){
        float reflectance=pow(1.-max(0.,dot(n,eye)),4.);
        vec3 r=reflect(-eye,n);
        float studioPanel=pow(max(0.,dot(r,normalize(vec3(-.5,.9,.65)))),mix(32.,6.,rough));
        result+=vec3(.42,.44,.46)*spec*.58+vec3(.14,.16,.18)*reflectance+vec3(.13,.14,.15)*studioPanel;
      }else if(uKind<.5){result+=vec3(.045)*spec;}
      // Decals inherit soft surface lighting but do not receive wood grain.
      gl_FragColor=vec4(clamp(result*uExposure,0.,1.),alpha);
    }
  `;
  function create(canvas, initialOptions) {
    const options = Object.assign(
      {
        background: [0.945, 0.94, 0.925, 1],
        pixelRatio: Math.min(global.devicePixelRatio || 1, 2),
        orthographic: false,
        lighting: 'daylight',
        exposure: 1.04,
        ground: true,
        spin: false,
        translucency: 0,
      },
      initialOptions || {},
    );
    const gl =
      canvas.getContext('webgl', {
        antialias: true,
        alpha: true,
        preserveDrawingBuffer: true,
        depth: true,
        stencil: false,
      }) || canvas.getContext('experimental-webgl', { antialias: true, alpha: true, preserveDrawingBuffer: true });
    if (!gl)
      throw new Error(
        'This browser could not start WebGL. Enable hardware acceleration or open the file in a current desktop browser.',
      );
    const attributes = {},
      uniforms = {};
    let program, noopTexture;
    function initializeGraphics() {
      const v = makeShader(gl, gl.VERTEX_SHADER, VS),
        f = makeShader(gl, gl.FRAGMENT_SHADER, FS);
      program = gl.createProgram();
      gl.attachShader(program, v);
      gl.attachShader(program, f);
      gl.linkProgram(program);
      if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program));
      gl.deleteShader(v);
      gl.deleteShader(f);
      gl.useProgram(program);
      for (const k of ['aPosition', 'aNormal', 'aUV']) attributes[k] = gl.getAttribLocation(program, k);
      for (const k of [
        'uProjection',
        'uView',
        'uModel',
        'uOffset',
        'uColor',
        'uEye',
        'uGrain',
        'uKind',
        'uOpacity',
        'uVariation',
        'uGrainScale',
        'uRoughness',
        'uUseTex',
        'uTexture',
        'uExposure',
        'uLighting',
        'uShadowCenter',
        'uShadowExtent',
        'uShadowStrength',
      ])
        uniforms[k] = gl.getUniformLocation(program, k);
      noopTexture = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, noopTexture);
      gl.texImage2D(
        gl.TEXTURE_2D,
        0,
        gl.RGBA,
        1,
        1,
        0,
        gl.RGBA,
        gl.UNSIGNED_BYTE,
        new Uint8Array([255, 255, 255, 255]),
      );
    }
    initializeGraphics();
    // A restored context has no buffers, programs or textures. Reuse the CPU
    // geometry, including any edits made during the interruption.
    function contextLost(event) {
      event.preventDefault();
    }
    function contextRestored() {
      initializeGraphics();
      meshes = meshes.map((m, i) => uploadMesh({ ...m.source, offset: m.offset }, i));
      floorMesh = null;
      refreshBounds();
      requestRender();
    }
    canvas.addEventListener('webglcontextlost', contextLost);
    canvas.addEventListener('webglcontextrestored', contextRestored);
    let meshes = [],
      sceneBounds = { min: [-75, 0, -25], max: [75, 150, 25] },
      destroyed = false,
      scheduled = false,
      fitted = false,
      floorMesh = null,
      frameId = 0,
      lastFrameTime = 0;
    let interactionHandlers = {};
    const claimedPointers = new Set(),
      frameObservers = new Set();
    const editingActive = () =>
      claimedPointers.size > 0 ||
      (typeof interactionHandlers.isDragging === 'function' && interactionHandlers.isDragging() === true);
    let yaw = 0.48,
      pitch = 0.38,
      distance = 340,
      target = [0, 75, 0],
      extent = 170,
      orthographic = !!options.orthographic,
      firstScene = true;
    const fov = (34 * Math.PI) / 180;
    function buffer(data, size) {
      const b = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, b);
      gl.bufferData(gl.ARRAY_BUFFER, data instanceof Float32Array ? data : new Float32Array(data), gl.STATIC_DRAW);
      return { buffer: b, size };
    }
    function texture(source) {
      const t = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      return t;
    }
    function releaseMesh(m) {
      for (const k of ['position', 'normal', 'uv']) if (m[k]) gl.deleteBuffer(m[k].buffer);
      if (m.texture) gl.deleteTexture(m.texture);
    }
    // Retain transformed CPU geometry for precise picking. A ray must hit the
    // same visible surface as the drawing, including exploded offsets.
    function updatePickGeometry(m) {
      const p = m.source.positions,
        a = m.matrix,
        o = m.offset,
        world = new Float64Array(p.length);
      const bounds = { min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity] };
      for (let i = 0; i < p.length; i += 3) {
        const x = p[i],
          y = p[i + 1],
          z = p[i + 2];
        world[i] = a[0] * x + a[4] * y + a[8] * z + a[12] + o[0];
        world[i + 1] = a[1] * x + a[5] * y + a[9] * z + a[13] + o[1];
        world[i + 2] = a[2] * x + a[6] * y + a[10] * z + a[14] + o[2];
        for (let j = 0; j < 3; j++) {
          bounds.min[j] = Math.min(bounds.min[j], world[i + j]);
          bounds.max[j] = Math.max(bounds.max[j], world[i + j]);
        }
      }
      m.pickPositions = world;
      m.pickBounds = bounds;
    }
    function uploadMesh(m, i = 0) {
      const p = m.positions instanceof Float32Array ? m.positions : new Float32Array(m.positions);
      if (p.length % 9) throw new Error('Mesh ' + (m.id || i) + ' is not a triangle list.');
      const mat = Object.assign(
        { kind: 'wood', color: [0.48, 0.3, 0.17], grainAxis: [1, 0, 0], variation: 1, grainScale: 1, roughness: 0.62 },
        m.material || {},
      );
      const tex = mat.texture ? texture(mat.texture) : null;
      const item = {
        id: m.id || String(i),
        label: m.label || m.id,
        position: buffer(p, 3),
        normal: buffer(m.normals || faceNormals(p), 3),
        uv: buffer(m.uvs || new Float32Array((p.length / 3) * 2), 2),
        count: p.length / 3,
        material: mat,
        offset: (m.offset || [0, 0, 0]).slice(),
        opacity: m.opacity === undefined ? 1 : m.opacity,
        matrix: m.matrix ? new Float32Array(m.matrix) : identity(),
        texture: tex,
        polygonOffset: !!m.polygonOffset,
        source: m,
      };
      updatePickGeometry(item);
      return item;
    }
    function refreshBounds() {
      const b = { min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity] };
      for (const m of meshes) {
        if (m.material.kind === 'floor') continue;
        for (let j = 0; j < 3; j++) {
          b.min[j] = Math.min(b.min[j], m.pickBounds.min[j]);
          b.max[j] = Math.max(b.max[j], m.pickBounds.max[j]);
        }
      }
      if (Number.isFinite(b.min[0])) sceneBounds = b;
      extent = Math.max(...sceneBounds.max.map((v, i) => v - sceneBounds.min[i]), 10);
      if (floorMesh) {
        releaseMesh(floorMesh);
        floorMesh = null;
      }
      if (meshes.length) {
        const y = sceneBounds.min[1] - 0.12,
          span = extent * 12,
          cx = (sceneBounds.min[0] + sceneBounds.max[0]) / 2,
          cz = (sceneBounds.min[2] + sceneBounds.max[2]) / 2;
        const a = [cx - span, y, cz - span],
          b = [cx - span, y, cz + span],
          c = [cx + span, y, cz + span],
          d = [cx + span, y, cz - span];
        floorMesh = uploadMesh({
          id: 'studio-ground',
          positions: [...a, ...b, ...c, ...a, ...c, ...d],
          normals: [0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0],
          material: { kind: 'floor', color: background().slice(0, 3) },
        });
      }
    }
    function setScene(input) {
      meshes.forEach(releaseMesh);
      meshes = input
        .filter((m) => m.positions && m.positions.length && m.visible !== false && m.material?.kind !== 'floor')
        .map(uploadMesh);
      refreshBounds();
      if (firstScene && options.autoFit !== false) {
        firstScene = false;
        fit(sceneBounds);
      } else requestRender();
    }
    function setOffsets(offsets) {
      for (const m of meshes)
        if (offsets[m.id]) {
          m.offset = offsets[m.id].slice();
          updatePickGeometry(m);
        }
      refreshBounds();
      requestRender();
    }
    function viewport() {
      const rect = canvas.getBoundingClientRect
        ? canvas.getBoundingClientRect()
        : { left: 0, top: 0, width: canvas.clientWidth || 800, height: canvas.clientHeight || 600 };
      const width = Math.max(canvas.clientWidth || rect.width || 800, 1),
        height = Math.max(canvas.clientHeight || rect.height || 600, 1);
      const ratio = clamp(options.pixelRatio || 1, 1, 2),
        aspect = Math.max(1, Math.round(width * ratio)) / Math.max(1, Math.round(height * ratio));
      return {
        left: rect.left || 0,
        top: rect.top || 0,
        width,
        height,
        aspect,
        displayWidth: Math.max(rect.width || width, 1),
        displayHeight: Math.max(rect.height || height, 1),
      };
    }
    function cameraBasis() {
      const back = [Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)];
      const right = norm(cross([0, 1, 0], back)),
        up = cross(back, right),
        eye = add(target, mul(back, distance));
      const rad = Math.max(
        Math.hypot(
          ...sceneBounds.max.map((v, i) => Math.max(Math.abs(v - target[i]), Math.abs(sceneBounds.min[i] - target[i]))),
        ),
        5,
      );
      return { back, right, up, eye, near: Math.max(0.2, distance - rad * 1.25), far: distance + rad * 4 + 500 };
    }
    // Coordinates returned by project are CSS pixels relative to the canvas;
    // depth is positive camera-space millimetres, useful for overlay sorting.
    function project(point) {
      const vp = viewport(),
        c = cameraBasis(),
        v = sub(point, c.eye),
        depth = -dot(v, c.back),
        half = (orthographic ? distance : depth) * Math.tan(fov / 2),
        aspect = vp.aspect;
      const nx = half ? dot(v, c.right) / (half * aspect) : Infinity,
        ny = half ? dot(v, c.up) / half : Infinity;
      const x = ((nx + 1) * vp.width) / 2,
        y = ((1 - ny) * vp.height) / 2;
      return {
        x,
        y,
        depth,
        visible:
          Number.isFinite(x) &&
          Number.isFinite(y) &&
          depth >= c.near &&
          depth <= c.far &&
          nx >= -1 &&
          nx <= 1 &&
          ny >= -1 &&
          ny <= 1,
        clientX: vp.left + (x * vp.displayWidth) / vp.width,
        clientY: vp.top + (y * vp.displayHeight) / vp.height,
      };
    }
    function getRay(clientX, clientY) {
      if (!Number.isFinite(clientX) || !Number.isFinite(clientY)) return null;
      const vp = viewport(),
        c = cameraBasis(),
        nx = (2 * (clientX - vp.left)) / vp.displayWidth - 1,
        ny = 1 - (2 * (clientY - vp.top)) / vp.displayHeight,
        half = Math.tan(fov / 2),
        aspect = vp.aspect;
      const across = add(mul(c.right, nx * half * aspect), mul(c.up, ny * half));
      return orthographic
        ? { origin: add(c.eye, mul(across, distance)), direction: mul(c.back, -1) }
        : { origin: c.eye.slice(), direction: norm(add(mul(c.back, -1), across)) };
    }
    function rayBox(ray, box, maxDistance) {
      let near = 0,
        far = maxDistance;
      for (let i = 0; i < 3; i++) {
        if (Math.abs(ray.direction[i]) < 1e-14) {
          if (ray.origin[i] < box.min[i] || ray.origin[i] > box.max[i]) return false;
          continue;
        }
        let a = (box.min[i] - ray.origin[i]) / ray.direction[i],
          b = (box.max[i] - ray.origin[i]) / ray.direction[i];
        if (a > b) {
          const t = a;
          a = b;
          b = t;
        }
        near = Math.max(near, a);
        far = Math.min(far, b);
        if (far < near) return false;
      }
      return far >= 0;
    }
    function effectiveOpacity(m) {
      const faded = m.material.kind === 'wood' || m.material.kind === 'char' || m.source.id === 'engraving';
      return m.opacity * (faded ? 1 - clamp(Number(options.translucency) || 0, 0, 100) / 100 : 1);
    }
    function pick(clientX, clientY, settings = {}) {
      const ray = getRay(clientX, clientY);
      if (!ray) return null;
      settings = settings || {};
      const throughWood =
        settings.throughWood === true || (settings.throughWood !== false && Number(options.translucency) >= 50);
      if (throughWood && !settings._xrayFallback) {
        const inner = pick(clientX, clientY, {
          ...settings,
          throughWood: false,
          _xrayFallback: true,
          filter: (m) => m.material?.kind === 'metal' && (!settings.filter || settings.filter(m)),
        });
        if (inner) return inner;
      }
      const camera = cameraBasis();
      let closest = Number.isFinite(settings.maxDistance) ? settings.maxDistance : Infinity,
        hit = null;
      for (const m of meshes) {
        // Engraving is a cosmetic transparent decal; select the base beneath it.
        if (
          m.material.kind === 'floor' ||
          effectiveOpacity(m) <= 0.01 ||
          m.source.pickable === false ||
          (!settings.includeDecals && m.texture && m.polygonOffset) ||
          (settings.filter && !settings.filter(m.source)) ||
          !rayBox(ray, m.pickBounds, closest)
        )
          continue;
        const p = m.pickPositions;
        for (let i = 0; i < p.length; i += 9) {
          const a = [p[i], p[i + 1], p[i + 2]],
            e1 = [p[i + 3] - a[0], p[i + 4] - a[1], p[i + 5] - a[2]],
            e2 = [p[i + 6] - a[0], p[i + 7] - a[1], p[i + 8] - a[2]];
          const h = cross(ray.direction, e2),
            det = dot(e1, h);
          if (Math.abs(det) < 1e-12) continue;
          const inv = 1 / det,
            s = sub(ray.origin, a),
            u = dot(s, h) * inv;
          if (u < -1e-9 || u > 1 + 1e-9) continue;
          const q = cross(s, e1),
            v = dot(ray.direction, q) * inv;
          if (v < -1e-9 || u + v > 1 + 1e-9) continue;
          const t = dot(e2, q) * inv;
          if (t < 0 || t >= closest) continue;
          const point = add(ray.origin, mul(ray.direction, t)),
            depth = -dot(sub(point, camera.eye), camera.back);
          if (depth < camera.near - 1e-8 || depth > camera.far + 1e-8) continue;
          closest = t;
          hit = {
            id: m.id,
            label: m.label,
            point,
            distance: t,
            normal: norm(cross(e1, e2)),
            source: m.source,
            triangle: i / 9,
          };
        }
      }
      return hit;
    }
    function onFrame(callback) {
      if (typeof callback !== 'function') return () => {};
      frameObservers.add(callback);
      requestRender();
      return () => frameObservers.delete(callback);
    }
    function fit(bounds) {
      if (bounds && bounds.min?.every(Number.isFinite) && bounds.max?.every(Number.isFinite)) sceneBounds = bounds;
      const b = sceneBounds;
      target = b.min.map((v, i) => (v + b.max[i]) / 2);
      const size = b.max.map((v, i) => v - b.min[i]);
      extent = Math.max(...size, 10);
      const aspect = Math.max(canvas.clientWidth || 800, 1) / Math.max(canvas.clientHeight || 600, 1);
      // Bounding sphere guarantees that an exploded model fits at any orbit.
      const radius = Math.max(Math.hypot(...size) / 2, 5);
      distance = (radius / Math.sin(fov / 2)) * 1.12 * Math.max(1, 1 / aspect);
      fitted = true;
      requestRender();
    }
    function setCameraPreset(name) {
      if (name === 'front') {
        yaw = 0;
        pitch = 0;
        orthographic = true;
      } else if (name === 'rear') {
        yaw = Math.PI;
        pitch = 0;
        orthographic = true;
      } else if (name === 'side') {
        yaw = Math.PI / 2;
        pitch = 0;
        orthographic = true;
      } else if (name === 'left') {
        yaw = -Math.PI / 2;
        pitch = 0;
        orthographic = true;
      } else if (name === 'top') {
        yaw = 0;
        pitch = Math.PI / 2 - 0.0001;
        orthographic = true;
      } else if (name === 'bottom') {
        yaw = 0;
        pitch = -Math.PI / 2 + 0.0001;
        orthographic = true;
      } else {
        yaw = 0.48;
        pitch = 0.38;
        orthographic = false;
      }
      requestRender();
    }
    function background() {
      if (options.lighting === 'dark') return [0.085, 0.105, 0.115, 1];
      if (options.lighting === 'warm') return [0.955, 0.934, 0.895, 1];
      return options.background || [0.945, 0.94, 0.925, 1];
    }
    function setOptions(next) {
      Object.assign(options, next || {});
      if (next && 'orthographic' in next) orthographic = !!next.orthographic;
      if (next && 'spin' in next) lastFrameTime = 0;
      options.exposure = Number.isFinite(options.exposure) ? clamp(options.exposure, 0.25, 3) : 1.04;
      options.translucency = clamp(Number(options.translucency) || 0, 0, 100);
      requestRender();
    }
    function zoom(factor) {
      if (Number.isFinite(factor) && factor > 0) {
        distance = clamp(distance * factor, extent * 0.1, extent * 60);
        requestRender();
      }
    }
    function resize() {
      const ratio = clamp(options.pixelRatio || 1, 1, 2),
        w = Math.max(1, Math.round((canvas.clientWidth || 800) * ratio)),
        h = Math.max(1, Math.round((canvas.clientHeight || 600) * ratio));
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
      requestRender();
    }
    function bind(b, loc) {
      gl.bindBuffer(gl.ARRAY_BUFFER, b.buffer);
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, b.size, gl.FLOAT, false, 0, 0);
    }
    function drawMesh(m) {
      const mat = m.material;
      bind(m.position, attributes.aPosition);
      bind(m.normal, attributes.aNormal);
      bind(m.uv, attributes.aUV);
      gl.uniformMatrix4fv(uniforms.uModel, false, m.matrix);
      gl.uniform3fv(uniforms.uOffset, m.offset);
      gl.uniform3fv(uniforms.uColor, mat.color);
      gl.uniform3fv(uniforms.uGrain, mat.grainAxis || [1, 0, 0]);
      gl.uniform1f(
        uniforms.uKind,
        mat.kind === 'wood' ? 0 : mat.kind === 'metal' ? 1 : mat.kind === 'floor' ? 3 : mat.kind === 'char' ? 4 : 2,
      );
      gl.uniform1f(uniforms.uOpacity, effectiveOpacity(m));
      gl.uniform1f(uniforms.uVariation, mat.variation === undefined ? 1 : mat.variation);
      gl.uniform1f(uniforms.uGrainScale, mat.grainScale || 1);
      gl.uniform1f(uniforms.uRoughness, mat.roughness === undefined ? 0.62 : mat.roughness);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, m.texture || noopTexture);
      gl.uniform1i(uniforms.uTexture, 0);
      gl.uniform1f(uniforms.uUseTex, m.texture ? 1 : 0);
      if (m.polygonOffset) {
        gl.enable(gl.POLYGON_OFFSET_FILL);
        gl.polygonOffset(-1, -1);
      } else gl.disable(gl.POLYGON_OFFSET_FILL);
      gl.drawArrays(gl.TRIANGLES, 0, m.count);
    }
    function render(time) {
      if (destroyed || gl.isContextLost()) return;
      const timed = Number.isFinite(time);
      if (timed && options.spin && !(global.document && global.document.hidden) && !pointers.size && !editingActive()) {
        if (lastFrameTime) yaw += Math.min(time - lastFrameTime, 60) * 0.00022;
        lastFrameTime = time;
      }
      const ratio = clamp(options.pixelRatio || 1, 1, 2),
        w = Math.max(1, Math.round((canvas.clientWidth || 800) * ratio)),
        h = Math.max(1, Math.round((canvas.clientHeight || 600) * ratio));
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
      gl.viewport(0, 0, canvas.width, canvas.height);
      const bg = background();
      gl.clearColor(bg[0], bg[1], bg[2], bg.length > 3 ? bg[3] : 1);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.enable(gl.DEPTH_TEST);
      gl.depthFunc(gl.LEQUAL);
      gl.disable(gl.CULL_FACE);
      gl.useProgram(program);
      const dir = [Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)],
        eye = add(target, mul(dir, distance));
      const rad = Math.max(
        Math.hypot(
          ...sceneBounds.max.map((v, i) => Math.max(Math.abs(v - target[i]), Math.abs(sceneBounds.min[i] - target[i]))),
        ),
        5,
      );
      const aspect = canvas.width / canvas.height,
        near = Math.max(0.2, distance - rad * 1.25),
        far = distance + rad * 4 + 500;
      const half = distance * Math.tan(fov / 2);
      const projection = orthographic
        ? ortho(-half * aspect, half * aspect, -half, half, near, far)
        : perspective(fov, aspect, near, far);
      gl.uniformMatrix4fv(uniforms.uProjection, false, projection);
      gl.uniformMatrix4fv(uniforms.uView, false, lookAt(eye, target, [0, 1, 0]));
      gl.uniform3fv(uniforms.uEye, eye);
      gl.uniform1f(uniforms.uExposure, options.exposure);
      gl.uniform1f(uniforms.uLighting, options.lighting === 'dark' ? 2 : options.lighting === 'warm' ? 1 : 0);
      const center = sceneBounds.min.map((v, i) => (v + sceneBounds.max[i]) / 2),
        size = sceneBounds.max.map((v, i) => v - sceneBounds.min[i]);
      gl.uniform3fv(uniforms.uShadowCenter, [center[0], sceneBounds.min[1], center[2]]);
      gl.uniform3fv(uniforms.uShadowExtent, [Math.max(size[0] * 0.52, 8), 1, Math.max(size[2] * 0.7, 18)]);
      gl.uniform1f(uniforms.uShadowStrength, options.lighting === 'dark' ? 0.32 : 0.2);
      gl.disable(gl.BLEND);
      gl.depthMask(true);
      if (options.ground && floorMesh && eye[1] >= sceneBounds.min[1]) {
        floorMesh.material.color = bg.slice(0, 3);
        drawMesh(floorMesh);
      }
      const opaque = meshes.filter((m) => effectiveOpacity(m) >= 0.999 && !m.texture),
        trans = meshes.filter((m) => effectiveOpacity(m) > 0.001 && (effectiveOpacity(m) < 0.999 || m.texture));
      opaque.forEach(drawMesh);
      if (trans.length) {
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
        gl.depthMask(false);
        // Geometry is often prepositioned with offset=0. Sort on actual world
        // bounds, not the exploded offset, so rear pockets precede front wood.
        const depth = (m) =>
          dot(
            sub(
              m.pickBounds.min.map((v, i) => (v + m.pickBounds.max[i]) / 2),
              eye,
            ),
            dir,
          );
        trans.sort((a, b) => depth(a) - depth(b));
        for (const m of trans) {
          if (m.texture) {
            gl.disable(gl.CULL_FACE);
            drawMesh(m);
            continue;
          }
          // Closed wooden parts blend their far skin before the near skin.
          // Depth testing retains the opaque metal as an occluder throughout.
          gl.enable(gl.CULL_FACE);
          gl.cullFace(gl.FRONT);
          drawMesh(m);
          gl.cullFace(gl.BACK);
          drawMesh(m);
        }
        gl.disable(gl.CULL_FACE);
        gl.depthMask(true);
        gl.disable(gl.BLEND);
      }
      gl.disable(gl.POLYGON_OFFSET_FILL);
      if (typeof options.onRender === 'function') options.onRender(getState());
      if (frameObservers.size) {
        const state = getState();
        for (const callback of frameObservers) callback(state);
      }
      if (timed && options.spin && !(global.document && global.document.hidden)) requestRender();
    }
    function requestRender() {
      if (!scheduled && !destroyed) {
        scheduled = true;
        frameId = global.requestAnimationFrame((time) => {
          scheduled = false;
          frameId = 0;
          render(time);
        });
      }
    }
    const pointers = new Map();
    let gesture = null;
    canvas.style.touchAction = 'none';
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    function capturePointer(id) {
      if (canvas.setPointerCapture)
        try {
          canvas.setPointerCapture(id);
        } catch (error) {
          /* A released browser pointer no longer accepts capture. */
        }
    }
    function releasePointer(id) {
      if (canvas.releasePointerCapture && (!canvas.hasPointerCapture || canvas.hasPointerCapture(id)))
        try {
          canvas.releasePointerCapture(id);
        } catch (error) {
          /* Capture may already have been cancelled by the browser. */
        }
    }
    function cancelClaims(reason) {
      for (const pointerId of Array.from(claimedPointers)) {
        claimedPointers.delete(pointerId);
        if (typeof interactionHandlers.pointerCancel === 'function')
          interactionHandlers.pointerCancel({ pointerId, type: 'pointercancel', reason, preventDefault() {} });
        releasePointer(pointerId);
      }
    }
    function setInteractionHandlers(handlers) {
      cancelClaims('handlers-changed');
      interactionHandlers = handlers || {};
    }
    function pointerDown(e) {
      if (e.button !== undefined && e.button !== 0 && e.button !== 1 && e.button !== 2) return;
      if (canvas.focus) canvas.focus({ preventScroll: true });
      // An existing camera gesture keeps additional pointers for pinch/pan.
      if (
        !pointers.size &&
        typeof interactionHandlers.pointerDown === 'function' &&
        interactionHandlers.pointerDown(e) === true
      ) {
        claimedPointers.add(e.pointerId);
        capturePointer(e.pointerId);
        if (e.preventDefault) e.preventDefault();
        requestRender();
        return;
      }
      // Avoid starting an orbit beside an in-progress edit if the editor elects
      // not to consume an additional pointer. The active edit stays isolated.
      if (claimedPointers.size) return;
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      capturePointer(e.pointerId);
      gesture =
        pointers.size > 1
          ? pinchSnapshot()
          : {
              type: e.button === 2 || e.button === 1 || e.shiftKey ? 'pan' : 'orbit',
              x: e.clientX,
              y: e.clientY,
              yaw,
              pitch,
              target: target.slice(),
            };
    }
    function pinchSnapshot() {
      const p = Array.from(pointers.values());
      return {
        type: 'pinch',
        distance: Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y),
        x: (p[0].x + p[1].x) / 2,
        y: (p[0].y + p[1].y) / 2,
        zoom: distance,
        target: target.slice(),
      };
    }
    function panBy(dx, dy, start) {
      const dir = [Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)],
        right = norm(cross([0, 1, 0], dir)),
        up = norm(cross(dir, right)),
        scale = (2 * distance * Math.tan(fov / 2)) / Math.max(canvas.clientHeight, 1);
      target = add(start, add(mul(right, -dx * scale), mul(up, dy * scale)));
    }
    function pointerMove(e) {
      if (claimedPointers.has(e.pointerId)) {
        if (typeof interactionHandlers.pointerMove === 'function') interactionHandlers.pointerMove(e);
        if (e.preventDefault) e.preventDefault();
        requestRender();
        return;
      }
      if (!pointers.has(e.pointerId) || !gesture) {
        if (!claimedPointers.size && typeof interactionHandlers.hover === 'function') interactionHandlers.hover(e);
        return;
      }
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (gesture.type === 'pinch' && pointers.size >= 2) {
        const p = Array.from(pointers.values()),
          d = Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y);
        distance = clamp((gesture.zoom * gesture.distance) / Math.max(d, 1), extent * 0.25, extent * 30);
        panBy((p[0].x + p[1].x) / 2 - gesture.x, (p[0].y + p[1].y) / 2 - gesture.y, gesture.target);
      } else if (gesture.type === 'orbit') {
        yaw = gesture.yaw - (e.clientX - gesture.x) * 0.007;
        pitch = clamp(gesture.pitch + (e.clientY - gesture.y) * 0.007, -Math.PI / 2 + 0.002, Math.PI / 2 - 0.002);
      } else if (gesture.type === 'pan') panBy(e.clientX - gesture.x, e.clientY - gesture.y, gesture.target);
      requestRender();
    }
    function pointerEnd(e, cancelled) {
      if (claimedPointers.delete(e.pointerId)) {
        const callback = cancelled ? interactionHandlers.pointerCancel : interactionHandlers.pointerUp;
        if (typeof callback === 'function') callback(e);
        releasePointer(e.pointerId);
        requestRender();
        return;
      }
      if (!pointers.delete(e.pointerId)) return;
      releasePointer(e.pointerId);
      if (pointers.size === 1) {
        const p = Array.from(pointers.values())[0];
        gesture = { type: 'orbit', x: p.x, y: p.y, yaw, pitch, target: target.slice() };
      } else if (!pointers.size) gesture = null;
    }
    function pointerUp(e) {
      pointerEnd(e, false);
    }
    function pointerCancel(e) {
      pointerEnd(e, true);
    }
    function lostPointerCapture(e) {
      if (claimedPointers.has(e.pointerId) || pointers.has(e.pointerId)) pointerEnd(e, true);
    }
    canvas.addEventListener('pointerdown', pointerDown);
    canvas.addEventListener('pointermove', pointerMove);
    canvas.addEventListener('pointerup', pointerUp);
    canvas.addEventListener('pointercancel', pointerCancel);
    canvas.addEventListener('lostpointercapture', lostPointerCapture);
    function wheel(e) {
      e.preventDefault();
      if (editingActive()) return;
      distance = clamp(distance * Math.exp(clamp(e.deltaY, -200, 200) * 0.0015), extent * 0.25, extent * 30);
      requestRender();
    }
    canvas.addEventListener('wheel', wheel, { passive: false });
    function keyboard(e) {
      if (typeof interactionHandlers.keyDown === 'function' && interactionHandlers.keyDown(e) === true) {
        e.preventDefault();
        return;
      }
      if (
        editingActive() &&
        (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', '+', '=', '-', '_'].includes(e.key) ||
          String(e.key).toLowerCase() === 'f')
      ) {
        e.preventDefault();
        return;
      }
      const step = e.shiftKey ? 0.15 : 0.07;
      if (e.key === 'ArrowLeft') yaw -= step;
      else if (e.key === 'ArrowRight') yaw += step;
      else if (e.key === 'ArrowUp') pitch = clamp(pitch + step, -Math.PI / 2 + 0.002, Math.PI / 2 - 0.002);
      else if (e.key === 'ArrowDown') pitch = clamp(pitch - step, -Math.PI / 2 + 0.002, Math.PI / 2 - 0.002);
      else if (e.key === '+' || e.key === '=') {
        zoom(0.88);
        e.preventDefault();
        return;
      } else if (e.key === '-' || e.key === '_') {
        zoom(1 / 0.88);
        e.preventDefault();
        return;
      } else if (e.key.toLowerCase() === 'f') {
        fit(sceneBounds);
        e.preventDefault();
        return;
      } else return;
      e.preventDefault();
      requestRender();
    }
    canvas.addEventListener('keydown', keyboard);
    if (canvas.tabIndex === undefined || canvas.tabIndex < 0) canvas.tabIndex = 0;
    function loseFocus() {
      cancelClaims('window-blur');
      for (const pointerId of pointers.keys()) releasePointer(pointerId);
      pointers.clear();
      gesture = null;
    }
    function visibility() {
      lastFrameTime = 0;
      if (global.document.hidden) loseFocus();
      else requestRender();
    }
    if (global.document?.addEventListener) global.document.addEventListener('visibilitychange', visibility);
    if (global.addEventListener) global.addEventListener('blur', loseFocus);
    function getState() {
      return {
        yaw,
        pitch,
        distance,
        target: target.slice(),
        orthographic,
        spinning: !!options.spin,
        lighting: options.lighting,
        exposure: options.exposure,
        ground: !!options.ground,
        translucency: clamp(Number(options.translucency) || 0, 0, 100),
        bounds: sceneBounds,
        meshCount: meshes.length,
        triangleCount: meshes.reduce((sum, m) => sum + m.count / 3, 0),
      };
    }
    function setState(s) {
      if (Number.isFinite(s.yaw)) yaw = s.yaw;
      if (Number.isFinite(s.pitch)) pitch = clamp(s.pitch, -Math.PI / 2 + 0.001, Math.PI / 2 - 0.001);
      if (Number.isFinite(s.distance) && s.distance > 0) distance = s.distance;
      if (Array.isArray(s.target) && s.target.length === 3 && s.target.every(Number.isFinite))
        target = s.target.slice();
      if ('orthographic' in s) orthographic = !!s.orthographic;
      if ('spinning' in s) {
        options.spin = !!s.spinning;
        lastFrameTime = 0;
      }
      requestRender();
    }
    const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(resize) : null;
    if (observer) observer.observe(canvas);
    function destroy() {
      canvas.removeEventListener('webglcontextlost', contextLost);
      canvas.removeEventListener('webglcontextrestored', contextRestored);
      loseFocus();
      destroyed = true;
      frameObservers.clear();
      if (frameId && global.cancelAnimationFrame) global.cancelAnimationFrame(frameId);
      if (floorMesh) releaseMesh(floorMesh);
      canvas.removeEventListener('keydown', keyboard);
      if (global.document?.removeEventListener) global.document.removeEventListener('visibilitychange', visibility);
      if (global.removeEventListener) global.removeEventListener('blur', loseFocus);
      if (observer) observer.disconnect();
      meshes.forEach(releaseMesh);
      gl.deleteTexture(noopTexture);
      gl.deleteProgram(program);
      canvas.removeEventListener('pointerdown', pointerDown);
      canvas.removeEventListener('pointermove', pointerMove);
      canvas.removeEventListener('pointerup', pointerUp);
      canvas.removeEventListener('pointercancel', pointerCancel);
      canvas.removeEventListener('lostpointercapture', lostPointerCapture);
      canvas.removeEventListener('wheel', wheel);
    }
    resize();
    return {
      setScene,
      setOffsets,
      setCameraPreset,
      fit,
      setOptions,
      zoom,
      resize,
      render,
      getState,
      setState,
      project,
      getRay,
      pick,
      setInteractionHandlers,
      onFrame,
      destroy,
      capture() {
        render();
        return canvas.toDataURL('image/png');
      },
    };
  }
  global.RP3D = { create, version: '6.1.0' };
})(globalThis);

/* Lay every physical part out for inspection. Rigid moves only; no geometry edits. */
(function (global) {
  'use strict';
  const I = [1, 0, 0, 0, 1, 0, 0, 0, 1];
  const matrices = {
    front: [-1, 0, 0, 0, 1, 0, 0, 0, -1],
    back: I,
    'base-top': [1, 0, 0, 0, 0, 1, 0, -1, 0],
    'base-bottom': [1, 0, 0, 0, 0, -1, 0, 1, 0],
    'hardware-side': I,
    metal: I,
  };
  const mul = (r, p) => [
    r[0] * p[0] + r[1] * p[1] + r[2] * p[2],
    r[3] * p[0] + r[4] * p[1] + r[5] * p[2],
    r[6] * p[0] + r[7] * p[1] + r[8] * p[2],
  ];
  const inverse = (r, p) => [
    r[0] * p[0] + r[3] * p[1] + r[6] * p[2],
    r[1] * p[0] + r[4] * p[1] + r[7] * p[2],
    r[2] * p[0] + r[5] * p[1] + r[8] * p[2],
  ];
  const add = (a, b) => a.map((v, i) => v + b[i]),
    sub = (a, b) => a.map((v, i) => v - b[i]);
  function meshWorldPoint(mesh, p) {
    const a = mesh.matrix,
      o = mesh.offset || [0, 0, 0];
    return a
      ? [
          a[0] * p[0] + a[4] * p[1] + a[8] * p[2] + a[12] + o[0],
          a[1] * p[0] + a[5] * p[1] + a[9] * p[2] + a[13] + o[1],
          a[2] * p[0] + a[6] * p[1] + a[10] * p[2] + a[14] + o[2],
        ]
      : add(p, o);
  }
  function meshWorldVector(mesh, p) {
    const a = mesh.matrix;
    return a
      ? [
          a[0] * p[0] + a[4] * p[1] + a[8] * p[2],
          a[1] * p[0] + a[5] * p[1] + a[9] * p[2],
          a[2] * p[0] + a[6] * p[1] + a[10] * p[2],
        ]
      : p.slice();
  }
  function toWorld(mesh, p) {
    const t = mesh.inspectionTransform;
    return t ? add(mul(t.rotation, p), t.translation) : p.slice();
  }
  function toSource(mesh, p) {
    const t = mesh.inspectionTransform;
    return t ? inverse(t.rotation, sub(p, t.translation)) : p.slice();
  }
  function direction(mesh, p) {
    const t = mesh.inspectionTransform;
    return t ? mul(t.rotation, p) : p.slice();
  }
  function inverseDirection(mesh, p) {
    const t = mesh.inspectionTransform;
    return t ? inverse(t.rotation, p) : p.slice();
  }
  function bounds(meshes) {
    const b = { min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity] };
    for (const m of meshes) {
      if (m.visible === false || !m.positions?.length || m.material?.kind === 'floor') continue;
      for (let i = 0; i < m.positions.length; i += 3) {
        const p = meshWorldPoint(m, m.positions.slice(i, i + 3));
        for (let j = 0; j < 3; j++) {
          b.min[j] = Math.min(b.min[j], p[j]);
          b.max[j] = Math.max(b.max[j], p[j]);
        }
      }
    }
    return Number.isFinite(b.min[0]) ? b : { min: [-1, 0, -1], max: [1, 1, 1] };
  }
  function groupId(m) {
    return m.layoutGroup || m.parentId || (m.id === 'engraving' ? 'base-top' : m.id.replace(/-pocket$/, ''));
  }
  function faceOf(group) {
    const m = group.meshes.find((m) => m.layoutFace);
    if (m) return m.layoutFace;
    if (group.id.startsWith('front-')) return 'front';
    if (group.id.startsWith('back-')) return 'back';
    if (group.id === 'base-top' || group.id === 'base-bottom') return group.id;
    return group.id === 'metal' ? 'metal' : 'hardware-side';
  }
  function shapeBounds(group) {
    const r = group.rotation,
      b = { min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity] };
    for (const m of group.meshes) {
      for (let i = 0; i < m.positions.length; i += 3) {
        const p = mul(r, meshWorldPoint(m, m.positions.slice(i, i + 3)));
        for (let j = 0; j < 3; j++) {
          b.min[j] = Math.min(b.min[j], p[j]);
          b.max[j] = Math.max(b.max[j], p[j]);
        }
      }
    }
    group.bounds = b;
    group.width = b.max[0] - b.min[0];
    group.height = b.max[1] - b.min[1];
    return group;
  }
  function pairUnits(groups, gap) {
    const used = new Set(),
      units = [],
      byId = new Map(groups.map((g) => [g.id, g]));
    const make = (parts) => {
      if (!parts.length) return;
      parts.forEach((p) => used.add(p.id));
      let x = 0;
      const h = Math.max(...parts.map((p) => p.height));
      for (const p of parts) {
        p.cellX = x;
        p.cellY = (h - p.height) / 2;
        x += p.width + gap;
      }
      units.push({ parts, width: x - gap, height: h });
    };
    for (const g of groups) {
      if (used.has(g.id)) continue;
      const m = g.id.match(/^(?:front|back)-(\d+)$/);
      if (m) {
        make([byId.get('front-' + m[1]), byId.get('back-' + m[1])].filter(Boolean));
        continue;
      }
      if (g.id === 'base-top' || g.id === 'base-bottom') {
        make([byId.get('base-top'), byId.get('base-bottom')].filter(Boolean));
        continue;
      }
      if (/^(screw|insert)-/.test(g.id)) {
        const n = g.id.replace(/^(screw|insert)-/, '');
        make([byId.get('screw-' + n), byId.get('insert-' + n)].filter(Boolean));
        continue;
      }
      make([g]);
    }
    return units;
  }
  function pack(units, gap, width) {
    const rows = [],
      placed = [];
    for (const u of units) {
      let row = rows.find((r) => r.used + gap + u.width <= width + 1e-7);
      if (!row) {
        row = { used: 0, height: u.height, items: [] };
        rows.push(row);
      }
      const x = row.used ? row.used + gap : 0;
      row.items.push({ u, x });
      row.used = x + u.width;
      row.height = Math.max(row.height, u.height);
    }
    let y = 0;
    for (const row of rows) {
      for (const item of row.items) placed.push({ u: item.u, x: item.x, y: y + (row.height - item.u.height) / 2 });
      y += row.height + gap;
    }
    const usedWidth = Math.max(...rows.map((r) => r.used), 1),
      usedHeight = Math.max(1, y - gap);
    return { placed, width: usedWidth, height: usedHeight };
  }
  function apply(scene, state, mode = state.view) {
    if (!['pockets', 'layout'].includes(mode)) return scene;
    const groups = [],
      byId = new Map(),
      sourceMeshes = scene.meshes.filter((m) => m.material?.kind !== 'floor');
    for (const mesh of sourceMeshes) {
      if (mesh.visible === false || !mesh.positions?.length) continue;
      const id = groupId(mesh);
      let group = byId.get(id);
      if (!group) {
        group = { id, label: mesh.label || id, meshes: [] };
        byId.set(id, group);
        groups.push(group);
      }
      group.meshes.push(mesh);
    }
    for (const g of groups) {
      g.face = faceOf(g);
      g.rotation = (matrices[g.face] || I).slice();
      shapeBounds(g);
    }
    const separation = Math.max(0, Math.min(100, Number(state.explode) || 0)) / 100;
    const gap = Math.max(8, Math.min(18, (state.width || 150) * 0.07)) + 18 * separation,
      units = pairUnits(groups, gap).sort((a, b) => b.height - a.height || b.width - a.width);
    if (!units.length) return { ...scene, meshes: [], layoutParts: [], inspectionMode: mode, bounds: bounds([]) };
    const minWidth = Math.max(...units.map((u) => u.width)),
      maxWidth = units.reduce((n, u) => n + u.width + gap, 0) - gap,
      area = units.reduce((n, u) => n + u.width * u.height, 0);
    let best = null,
      bestCost = Infinity;
    for (let i = 0; i <= 28; i++) {
      const width = minWidth + ((Math.min(maxWidth, Math.max(minWidth, Math.sqrt(area) * 2.3)) - minWidth) * i) / 28,
        result = pack(units, gap, width),
        ratio = result.width / result.height,
        fill = area / (result.width * result.height),
        cost = Math.abs(Math.log(ratio / 1.12)) * 0.75 + (1 - fill) * 0.8;
      if (cost < bestCost) {
        best = result;
        bestCost = cost;
      }
    }
    const meshes = [],
      layoutParts = [];
    for (const cell of best.placed)
      for (const g of cell.u.parts) {
        const x = cell.x + g.cellX - best.width / 2,
          y = best.height - (cell.y + g.cellY + g.height),
          translation = [x - g.bounds.min[0], y - g.bounds.min[1], -g.bounds.max[2]],
          transform = { rotation: g.rotation.slice(), translation, group: g.id };
        const transformed = [];
        for (const src of g.meshes) {
          const p = [],
            n = [];
          for (let i = 0; i < src.positions.length; i += 3)
            p.push(...add(mul(g.rotation, meshWorldPoint(src, src.positions.slice(i, i + 3))), translation));
          if (src.normals)
            for (let i = 0; i < src.normals.length; i += 3)
              n.push(...mul(g.rotation, meshWorldVector(src, src.normals.slice(i, i + 3))));
          const material = { ...src.material };
          if (material.grainAxis) material.grainAxis = mul(g.rotation, meshWorldVector(src, material.grainAxis));
          const m = {
            ...src,
            positions: p,
            normals: n.length ? n : undefined,
            matrix: undefined,
            offset: [0, 0, 0],
            material,
            inspectionTransform: transform,
            layoutGroup: g.id,
            layoutFace: g.face,
            sourceOffset: (src.offset || [0, 0, 0]).slice(),
            visible: true,
          };
          meshes.push(m);
          transformed.push(m);
        }
        layoutParts.push({
          id: g.id,
          label: g.label,
          face: g.face,
          meshIds: g.meshes.map((m) => m.id),
          bounds: bounds(transformed),
          transform,
          pocketNormal: ['front', 'back', 'base-top', 'base-bottom'].includes(g.face) ? [0, 0, 1] : null,
        });
      }
    return {
      ...scene,
      meshes,
      bounds: bounds(meshes),
      layoutParts,
      inspectionMode: mode,
      inspectionGap: gap,
      engraving: scene.engraving ? { ...scene.engraving, laidOut: true } : null,
    };
  }
  global.InspectionLayout = { apply, bounds, toWorld, toSource, direction, inverseDirection };
})(typeof window === 'undefined' ? globalThis : window);

/* Physical display orientation for MoTrPAC. Source cut geometry stays canonical. */
(function (global) {
  'use strict';
  const I = [1, 0, 0, 0, 1, 0, 0, 0, 1],
    FLAT = [1, 0, 0, 0, 0, 1, 0, -1, 0];
  const mul = (r, p) => [
    r[0] * p[0] + r[1] * p[1] + r[2] * p[2],
    r[3] * p[0] + r[4] * p[1] + r[5] * p[2],
    r[6] * p[0] + r[7] * p[1] + r[8] * p[2],
  ];
  const add = (a, b) => a.map((v, i) => v + b[i]);
  function point(transform, p) {
    return add(mul(transform.rotation, p), transform.translation);
  }
  function inversePoint(transform, p) {
    const r = transform.rotation,
      q = p.map((v, i) => v - transform.translation[i]);
    return [
      r[0] * q[0] + r[3] * q[1] + r[6] * q[2],
      r[1] * q[0] + r[4] * q[1] + r[7] * q[2],
      r[2] * q[0] + r[5] * q[1] + r[8] * q[2],
    ];
  }
  function vector(transform, p) {
    return mul(transform.rotation, p);
  }
  function meshPoint(mesh, p, withOffset = true) {
    const a = mesh.matrix,
      o = withOffset ? mesh.offset || [0, 0, 0] : [0, 0, 0];
    return a
      ? [
          a[0] * p[0] + a[4] * p[1] + a[8] * p[2] + a[12] + o[0],
          a[1] * p[0] + a[5] * p[1] + a[9] * p[2] + a[13] + o[1],
          a[2] * p[0] + a[6] * p[1] + a[10] * p[2] + a[14] + o[2],
        ]
      : add(p, o);
  }
  function meshVector(mesh, p) {
    const a = mesh.matrix;
    return a
      ? [
          a[0] * p[0] + a[4] * p[1] + a[8] * p[2],
          a[1] * p[0] + a[5] * p[1] + a[9] * p[2],
          a[2] * p[0] + a[6] * p[1] + a[10] * p[2],
        ]
      : p.slice();
  }
  function bounds(meshes, { ignoreOffsets = false, all = false, transform = null } = {}) {
    const b = { min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity] };
    for (const mesh of meshes || []) {
      if ((!all && mesh.visible === false) || mesh.material?.kind === 'floor') continue;
      for (let i = 0; i < (mesh.positions?.length || 0); i += 3) {
        let p = meshPoint(mesh, mesh.positions.slice(i, i + 3), !ignoreOffsets);
        if (transform) p = point(transform, p);
        for (let j = 0; j < 3; j++) {
          b.min[j] = Math.min(b.min[j], p[j]);
          b.max[j] = Math.max(b.max[j], p[j]);
        }
      }
    }
    return Number.isFinite(b.min[0]) ? b : { min: [-1, 0, -1], max: [1, 1, 1] };
  }
  function normalizedMode(mode) {
    return mode === 'wall' ? 'wall' : 'flat';
  }
  function settings(scene, state, mode = 'flat') {
    const display = normalizedMode(mode),
      canonical = bounds(scene.meshes, { ignoreOffsets: true, all: true });
    // Keep the drawing's in-plane origin fixed as its size changes. Centering is
    // the viewer's job; a size-dependent origin would distort drag derivatives.
    const transform = {
      rotation: (display === 'flat' ? FLAT : I).slice(),
      translation: display === 'flat' ? [0, -canonical.min[2], 0] : [0, 0, 0],
      group: 'motrpac-display',
      parameterTranslations:
        display === 'flat'
          ? { wood: [0, state.matchFaces ? 1 : 0, 0], backWood: [0, state.matchFaces ? 0 : 1, 0] }
          : {},
    };
    const physicalBounds = bounds(scene.meshes, { ignoreOffsets: true, all: true, transform });
    return { mode: display, transform, canonicalBounds: canonical, physicalBounds };
  }
  function transformMesh(src, transform) {
    const positions = [],
      normals = [];
    for (let i = 0; i < src.positions.length; i += 3)
      positions.push(...point(transform, meshPoint(src, src.positions.slice(i, i + 3))));
    if (src.normals)
      for (let i = 0; i < src.normals.length; i += 3)
        normals.push(...vector(transform, meshVector(src, src.normals.slice(i, i + 3))));
    const material = { ...src.material };
    if (material.grainAxis) material.grainAxis = vector(transform, meshVector(src, material.grainAxis));
    // Reuse the editor's existing rigid-transform interface. Its source-point and
    // source-axis math already handles this metadata in laid-out inspection views.
    return {
      ...src,
      positions,
      normals: normals.length ? normals : undefined,
      matrix: undefined,
      offset: [0, 0, 0],
      material,
      inspectionTransform: {
        rotation: transform.rotation.slice(),
        translation: transform.translation.slice(),
        group: transform.group,
      },
      sourceOffset: (src.offset || [0, 0, 0]).slice(),
      displayTransform: transform,
    };
  }
  function axisForParameter(mesh, sourceAxis, key) {
    const transform = mesh?.displayTransform;
    if (!transform) return sourceAxis.slice();
    return add(vector(transform, sourceAxis), transform.parameterTranslations?.[key] || [0, 0, 0]);
  }
  function apply(scene, state, mode = 'flat') {
    if (state?.logo !== 'motrpac') return scene;
    const config = settings(scene, state, mode),
      flat = config.mode === 'flat';
    const assembled = state.view === 'assembled' && !(Number(state.explode) > 0);
    const orient = flat && assembled;
    const meshes = orient
      ? scene.meshes.map((m) => (m.positions?.length ? transformMesh(m, config.transform) : m))
      : scene.meshes;
    const assumption = flat
      ? 'MoTrPAC is laid flat, with the broad rear wooden faces against the surface. Freestanding tipping ratings do not apply.'
      : 'MoTrPAC is wall mounted. Freestanding tipping ratings do not apply; wall anchors and hanging hardware are not modeled.';
    const notes = (scene.massGeometry?.notes || []).filter(
      (n) => !/MoTrPAC support is a two-foot contact estimate/i.test(n),
    );
    notes.push(assumption);
    const massGeometry = scene.massGeometry
      ? {
          ...scene.massGeometry,
          parts: scene.massGeometry.parts.map((p) => ({ ...p, centroid: point(config.transform, p.centroid) })),
          support: { outline: [], y: 0, center: [0, 0], kind: 'not-applicable', assumption },
          analysisMode: 'mass-only',
          displayMode: config.mode,
          displayTransform: config.transform,
          notes,
          assembledHeightMm: config.physicalBounds.max[1] - config.physicalBounds.min[1],
          topPoint: [
            (config.physicalBounds.min[0] + config.physicalBounds.max[0]) / 2,
            config.physicalBounds.max[1],
            (config.physicalBounds.min[2] + config.physicalBounds.max[2]) / 2,
          ],
        }
      : null;
    return {
      ...scene,
      meshes,
      bounds: bounds(meshes),
      massGeometry,
      physicalDisplayBounds: config.physicalBounds,
      displayPresentation: {
        logo: 'motrpac',
        mode: config.mode,
        massOnly: true,
        geometryOriented: orient,
        assembled,
        transform: config.transform,
        assumption,
        showGround: flat && assembled,
      },
      info: {
        ...scene.info,
        displayMode: config.mode,
        analysisMode: 'mass-only',
        assembledHeight: config.physicalBounds.max[1] - config.physicalBounds.min[1],
        assembledDepth: config.physicalBounds.max[2] - config.physicalBounds.min[2],
      },
      pieces: (scene.pieces || []).map((p) => ({ ...p, displayTransform: orient ? config.transform : undefined })),
    };
  }
  global.DisplayModes = { apply, settings, normalizedMode, point, inversePoint, vector, axisForParameter };
})(typeof window === 'undefined' ? globalThis : window);

/* Direct manipulation of the existing sculpture parameters. No free meshes. */
(function (global) {
  'use strict';
  const copy = (x) => JSON.parse(JSON.stringify(x));
  const add = (a, b, k = 1) => a.map((v, i) => v + k * b[i]),
    sub = (a, b) => a.map((v, i) => v - b[i]),
    dot = (a, b) => a.reduce((n, v, i) => n + v * b[i], 0);
  const len = (a) => Math.hypot(...a),
    mul = (a, k) => a.map((v) => v * k),
    unit = (a) => mul(a, 1 / Math.max(len(a), 1e-12));
  const cross2 = (a, b) => a[0] * b[1] - a[1] * b[0],
    clamp = (x, a, b) => Math.max(a, Math.min(b, x));
  const format = (v, u) =>
    Number(v)
      .toFixed(u === '%' ? 1 : 2)
      .replace(/\.?0+$/, '') + u;
  function create(config) {
    const { canvas, overlay, viewer, getState, getScene, getLimits, onChange, onRestore } = config;
    const doc = canvas.ownerDocument || global.document;
    const formatValue = (value, unit, key) =>
      config.formatValue ? config.formatValue(value, unit, key) : format(value, unit);
    let enabled = false,
      selection = null,
      drag = null,
      handles = [],
      guides = [],
      history = [],
      future = [],
      lastLogo = getState().logo,
      lastHover = 0,
      destroyed = false,
      lastFrontSign = 1;
    let hoveredHandle = null,
      focusedHandle = null,
      keyboardIntent = true,
      touchMode = !!global.matchMedia?.('(hover: none)').matches;
    const elements = new Map(),
      lineElements = [];
    let statusSignature = '';
    const make = (tag, svg = false) =>
      svg && doc.createElementNS ? doc.createElementNS('http://www.w3.org/2000/svg', tag) : doc.createElement(tag);
    const style = make('style');
    style.textContent = `
 .direct-editor-overlay{position:absolute;inset:0;pointer-events:none;overflow:hidden;z-index:4;touch-action:none}
 .direct-editor-guides{position:absolute;inset:0;width:100%;height:100%;overflow:visible;pointer-events:none}
 .direct-editor-guide{stroke:#236a65;stroke-width:1.5;stroke-dasharray:4 3;fill:none;opacity:.38;vector-effect:non-scaling-stroke}
 .direct-editor-guide.leader{stroke-dasharray:none;opacity:.42}
 .direct-editor-handle{position:absolute;width:32px;height:32px;min-height:32px;border:1.5px solid #1c655e;border-radius:50%;padding:0;display:grid;place-items:center;background:#f9fff1aa;color:#17554f;font:600 17px/1 system-ui,sans-serif;box-shadow:0 2px 7px #102f301a;transform:translate(-50%,-50%);pointer-events:auto;touch-action:none;cursor:grab;z-index:2;opacity:0;transition:opacity 100ms ease}
 .direct-editor-handle[data-kind="size"]{border-radius:6px;width:30px;height:30px;min-height:30px;font-size:16px}
 .direct-editor-handle.is-hovered,.direct-editor-handle:hover{opacity:.7;background:#e1f0e8aa;border-color:#0e5047}
 .direct-editor-handle:focus-visible,.direct-editor-handle.is-keyboard-focused{opacity:.8;outline:2px solid #579b8c99;outline-offset:2px}
 .direct-editor-handle:active,.direct-editor-handle.is-dragging{opacity:.82;background:#255e52aa;color:white}
 .direct-editor-handle[aria-disabled="true"]{background:#eceee888;border-color:#8d9990;color:#6d7c73;cursor:not-allowed}
 .direct-editor-overlay.touch-handles.has-selection .direct-editor-handle{opacity:.38}
 .direct-editor-overlay.touch-handles.has-selection .direct-editor-handle.is-dragging{opacity:.82}
 @media(hover:none){.direct-editor-overlay.has-selection .direct-editor-handle{opacity:.38}.direct-editor-overlay.has-selection .direct-editor-handle.is-dragging{opacity:.82}}
 @media(pointer:coarse){.direct-editor-handle{width:40px;height:40px;min-height:40px}.direct-editor-handle[data-kind="size"]{width:38px;height:38px;min-height:38px}}
 @media(prefers-reduced-motion:reduce){.direct-editor-handle{transition:none}}
 `;
    overlay.appendChild(style);
    overlay.classList.add
      ? overlay.classList.add('direct-editor-overlay')
      : overlay.classList.toggle('direct-editor-overlay', true);
    const svg = make('svg', true);
    svg.setAttribute('class', 'direct-editor-guides');
    svg.setAttribute('aria-hidden', 'true');
    overlay.appendChild(svg);
    const rect = () =>
      canvas.getBoundingClientRect
        ? canvas.getBoundingClientRect()
        : { left: 0, top: 0, width: canvas.clientWidth || 800, height: canvas.clientHeight || 600 };
    const frontSign = () => (Math.cos(viewer.getState().yaw) >= 0 ? 1 : -1);
    const scene = () => getScene() || { meshes: [], info: {} };
    const baseH = (s) => s.baseWood + (s.matchBase ? s.baseWood : s.upperWood),
      logoY = (s) => (s.logo === 'rp' ? baseH(s) + s.stem : 0);
    const mesh = (id) => scene().meshes.find((m) => m.id === id && m.visible !== false);
    function selectedLabel() {
      if (!selection) return 'Choose a part';
      if (selection.kind === 'connector')
        return selection.id === 'left-lower'
          ? 'Left end connector'
          : selection.id === 'left-upper'
            ? 'Left side connector'
            : selection.id === 'small-upper'
              ? 'Small piece · upper connector'
              : 'Small piece · lower connector';
      if (selection.kind === 'post')
        return global.LogoModel.rpPlan(getState()).stems[selection.index]?.label || 'Metal post';
      if (selection.kind === 'wood') return mesh(selection.id)?.label || 'Wooden logo face';
      if (selection.kind === 'base') return selection.id === 'base-bottom' ? 'Base · lower slab' : 'Base · upper slab';
      if (selection.kind === 'core')
        return (core(getState(), selection.index)?.label || 'Metal') + ' · widened interior';
      if (selection.kind === 'web') return (web(getState(), selection.index)?.label || 'Metal') + ' · narrow spine';
      return 'Continuous metal insert';
    }
    function hint() {
      if (!enabled) return 'Drag to rotate. Switch to Edit to select and resize parts.';
      if (drag)
        return drag.limited
          ? 'Reached the limit for this geometry. Release to finish; Esc cancels.'
          : 'Drag along the guide. Release to finish; Esc cancels.';
      if (!selection)
        return 'Click a part, then hover near its edges for handles. Drag a metal bridge to move its entry; drag empty space to rotate.';
      if (selection.kind === 'connector')
        return selection.id === 'left-upper'
          ? 'Use the edge handles for shared web width and sheet thickness.'
          : 'Drag the middle to slide along the short face; edge handles change width and thickness.';
      if (selection.kind === 'wood')
        return getState().logo === 'rp'
          ? 'Drag the wood to lift the logo. Edge handles set overall width and face thickness.'
          : 'Edge handles scale the complete logo or change face thickness; source spacing stays linked.';
      if (selection.kind === 'base') return 'Drag the slab or use its handles for thickness, width, and depth.';
      if (selection.kind === 'core')
        return 'Drag an end for widened length, a side for width, or ∠ for flare angle. Use the sidebar for the narrow spine.';
      if (selection.kind === 'web')
        return 'Drag an end for narrow-spine length or a side for its width. Required entry connections remain joined.';
      if (selection.kind === 'post')
        return 'Drag the post to change its height. Edge handles change its width and metal thickness.';
      return getState().logo === 'motrpac'
        ? 'Scale the complete matched insert, or change its sheet thickness.'
        : 'Use the thickness handle, or select an exposed bridge to move its entry.';
    }
    function status(extra = {}) {
      const h = drag?.handle,
        s = getState(),
        data = {
          enabled,
          selection: selection ? copy(selection) : null,
          label: selectedLabel(),
          hint: hint(),
          dragging: !!drag?.moved,
          parameter: h?.key || null,
          value: h ? s[h.key] : null,
          unit: h?.unit || '',
          canUndo: history.length > 0,
          canRedo: future.length > 0,
          limited: !!drag?.limited,
          ...extra,
        };
      const sig = JSON.stringify(data);
      if (sig !== statusSignature) {
        statusSignature = sig;
        if (config.onStatus) config.onStatus(data);
      }
    }
    function getBounds(id) {
      const m = mesh(id);
      if (!m) return null;
      const lo = [Infinity, Infinity, Infinity],
        hi = [-Infinity, -Infinity, -Infinity],
        off = m.offset || [0, 0, 0];
      for (let i = 0; i < m.positions.length; i += 3) {
        const p = sourcePoint(
          m,
          m.positions.slice(i, i + 3).map((v, j) => v + off[j]),
        );
        for (let j = 0; j < 3; j++) {
          lo[j] = Math.min(lo[j], p[j]);
          hi[j] = Math.max(hi[j], p[j]);
        }
      }
      return { min: lo, max: hi, center: lo.map((v, i) => (v + hi[i]) / 2), offset: m.sourceOffset || off };
    }
    function rayGap(c, poly) {
      const e = c.entry,
        n = c.outward;
      let best = Infinity;
      for (let i = 0; i < poly.length; i++) {
        const a = poly[i],
          b = poly[(i + 1) % poly.length],
          v = sub(b, a),
          den = cross2(n, v);
        if (Math.abs(den) < 1e-10) continue;
        const q = sub(a, e),
          t = cross2(q, v) / den,
          u = cross2(q, n) / den;
        if (t > 1e-6 && u >= -1e-7 && u <= 1 + 1e-7) best = Math.min(best, t);
      }
      return Number.isFinite(best) ? best : Math.max(0.5, len(sub(c.mainAnchor, e)) * 0.35);
    }
    function connectors(s) {
      if (s.logo !== 'rp' || !s.showMetal) return [];
      const plan = global.LogoModel.rpPlan(s),
        main = plan.components[1].positive[0],
        y = logoY(s),
        z = (frontSign() * s.metal) / 2;
      return [
        ...plan.leftConnectorDetails.map((c) => ({
          ...c,
          id: 'left-' + c.end,
          key: c.end === 'lower' ? 'leftEntry' : null,
        })),
        ...plan.connectorDetails.map((c) => ({
          ...c,
          id: 'small-' + c.end,
          key: c.end === 'upper' ? 'smallUpperEntry' : 'smallLowerEntry',
        })),
      ].map((c) => {
        const gap = rayGap(c, main),
          center = add(c.entry, c.outward, gap / 2),
          normal = [-c.outward[1], c.outward[0], 0];
        return {
          ...c,
          gap,
          center: [center[0], center[1] + y, z],
          normal,
          worldEntry: [c.entry[0], c.entry[1] + y, z],
          worldEnd: [c.entry[0] + c.outward[0] * gap, c.entry[1] + c.outward[1] * gap + y, z],
        };
      });
    }
    function connector(s, id) {
      return connectors(s).find((c) => c.id === id);
    }
    function connectorAxis(s, c) {
      if (!c.key) return null;
      const t = { ...s, [c.key]: s[c.key] + 0.05 },
        other = connector(t, c.id);
      return other
        ? mul(sub(other.center, c.center), 20)
        : [(c.face[1][0] - c.face[0][0]) / 100, (c.face[1][1] - c.face[0][1]) / 100, 0];
    }
    function handle(id, key, label, point, axis, kind = 'size', extras = {}) {
      return {
        id,
        key,
        label,
        point,
        axis,
        kind,
        unit: key.endsWith('Entry') ? '%' : key.endsWith('Angle') ? '°' : ' mm',
        ...extras,
      };
    }
    function cores(s) {
      return s.logo === 'rp' ? global.LogoModel.rpPlan(s).coreDetails || [] : [];
    }
    function core(s, index) {
      return cores(s).find((c) => c.componentIndex === index);
    }
    function webs(s) {
      return s.logo === 'rp' ? global.LogoModel.rpPlan(s).webDetails || [] : [];
    }
    function web(s, index) {
      return webs(s).find((c) => c.componentIndex === index);
    }
    function sourcePoint(m, p) {
      return global.InspectionLayout && m?.inspectionTransform ? global.InspectionLayout.toSource(m, p) : p;
    }
    function displayPoint(m, p) {
      return global.InspectionLayout && m?.inspectionTransform ? global.InspectionLayout.toWorld(m, p) : p;
    }
    function displayAxis(m, p) {
      return global.InspectionLayout && m?.inspectionTransform ? global.InspectionLayout.direction(m, p) : p;
    }
    function insideLoop(p, loop) {
      let yes = false;
      for (let i = 0, j = loop.length - 1; i < loop.length; j = i++) {
        const a = loop[i],
          b = loop[j];
        if (a[1] > p[1] !== b[1] > p[1] && p[0] < ((b[0] - a[0]) * (p[1] - a[1])) / (b[1] - a[1]) + a[0]) yes = !yes;
      }
      return yes;
    }
    function thicknessHandle(s, point) {
      const sign = frontSign();
      return handle(
        'metal-thickness',
        'metal',
        'Metal sheet thickness',
        [point[0], point[1], (sign * s.metal) / 2],
        [0, 0, sign * 0.5],
      );
    }
    function woodPoint(s, sel) {
      const m = mesh(sel.id),
        off = m?.sourceOffset || m?.offset || [0, 0, 0],
        back = sel.id.startsWith('back-');
      return [
        (sel.uv?.[0] ?? 0) * s.width,
        (sel.uv?.[1] ?? 0.5) * s.width + logoY(s),
        (back ? -(s.matchFaces ? s.wood : s.backWood) : s.wood) + off[2],
      ];
    }
    function scaleHandles(s, z) {
      const height =
          s.logo === 'rp'
            ? global.LogoModel.rpPlan(s).height
            : s.width * (global.MotrpacConcept?.source.height / global.MotrpacConcept?.source.width || 0.8),
        y = logoY(s) + height / 2;
      return [-1, 1].map((sign) =>
        handle(
          'logo-width-' + sign,
          'width',
          'Whole logo width',
          [(sign * s.width) / 2, y, z],
          [sign * 0.5, height / (2 * s.width), 0],
        ),
      );
    }
    function basePoint(s, sel) {
      const b = getBounds(sel.id),
        off = b?.offset || [0, 0, 0],
        top = sel.id !== 'base-bottom';
      return [
        (sel.uv?.[0] || 0) * s.baseWidth + off[0],
        (top ? baseH(s) : s.baseWood) + off[1],
        (sel.uv?.[1] || 0) * s.baseDepth + off[2],
      ];
    }
    function sourceDescriptor(s) {
      if (!selection) {
        const dots = connectors(s)
          .filter((c) => c.key)
          .map((c) =>
            handle(
              'entry-move-' + c.id,
              c.key,
              'Move ' +
                (c.id.startsWith('left-')
                  ? 'left connector'
                  : c.id === 'small-upper'
                    ? 'upper connector'
                    : 'lower connector'),
              c.center,
              connectorAxis(s, c),
              'move',
              { select: { kind: 'connector', id: c.id } },
            ),
          );
        return { handles: dots, guides: [], body: null };
      }
      let out = [],
        lines = [],
        body = null;
      if (selection.kind === 'connector') {
        const c = connector(s, selection.id);
        if (!c) return null;
        if (c.key) {
          const h = handle(
            'entry-move-' + c.id,
            c.key,
            'Entry along the short face',
            c.center,
            connectorAxis(s, c),
            'move',
          );
          out.push(h);
          body = h;
          const limits = getLimits()[c.key],
            a = connector({ ...s, [c.key]: limits.min }, c.id),
            b = connector({ ...s, [c.key]: limits.max }, c.id);
          if (a && b) lines.push([a.center, b.center]);
        }
        for (const sign of [-1, 1])
          out.push(
            handle(
              'web-width-' + sign,
              'web',
              'Shared metal web width',
              add(c.center, c.normal, (sign * s.web) / 2),
              mul(c.normal, sign * 0.5),
            ),
          );
        out.push(thicknessHandle(s, c.center));
        lines.push([add(c.center, c.normal, -s.web / 2), add(c.center, c.normal, s.web / 2)]);
      } else if (selection.kind === 'core') {
        if (s.logo !== 'rp' || !s.showMetal) return null;
        const c = core(s, selection.index);
        if (!c) return null;
        const z = (frontSign() * s.metal) / 2,
          world = (p) => [p[0], p[1] + logoY(s), z],
          axis = (a) => [a[0], a[1], 0],
          prefix = 'core-' + selection.index + '-';
        for (let i = 0; i < (c.ends || []).length; i++)
          out.push(
            handle(prefix + 'length-' + i, c.lengthKey, 'Interior length', world(c.ends[i]), axis(c.lengthAxes[i])),
          );
        for (const sign of [-1, 1])
          out.push(
            handle(
              prefix + 'width-' + sign,
              c.widthKey,
              'Interior width',
              world(add(c.center, c.normal, (sign * c.width) / 2)),
              axis(mul(c.normal, sign * 0.5)),
            ),
          );
        if (c.flarePoint) {
          let derivative = c.flareAxis;
          if (!derivative) {
            const other = core({ ...s, [c.angleKey]: s[c.angleKey] + 0.1 }, selection.index);
            if (other?.flarePoint) derivative = mul(sub(other.flarePoint, c.flarePoint), 10);
          }
          if (derivative)
            out.push(
              handle(prefix + 'flare', c.angleKey, 'Flare angle', world(c.flarePoint), axis(derivative), 'angle'),
            );
        }
        out.push(thicknessHandle(s, world(c.center)));
      } else if (selection.kind === 'web') {
        if (s.logo !== 'rp' || !s.showMetal) return null;
        const c = web(s, selection.index);
        if (!c) return null;
        const z = (frontSign() * s.metal) / 2,
          world = (p) => [p[0], p[1] + logoY(s), z],
          axis = (a) => [a[0], a[1], 0],
          prefix = 'narrow-' + selection.index + '-';
        for (let i = 0; i < (c.ends || []).length; i++)
          if (c.lengthAxes?.[i])
            out.push(
              handle(
                prefix + 'length-' + i,
                c.lengthKey,
                'Narrow spine length',
                world(c.ends[i]),
                axis(c.lengthAxes[i]),
              ),
            );
        if (c.center && c.normal)
          for (const sign of [-1, 1])
            out.push(
              handle(
                prefix + 'width-' + sign,
                c.widthKey,
                'Narrow spine width',
                world(add(c.center, c.normal, (sign * c.width) / 2)),
                axis(mul(c.normal, sign * 0.5)),
              ),
            );
        if (c.center) out.push(thicknessHandle(s, world(c.center)));
      } else if (selection.kind === 'post') {
        if (s.logo !== 'rp' || !s.showMetal) return null;
        const p = global.LogoModel.rpPlan(s).stems[selection.index];
        if (!p) return null;
        const z = (frontSign() * s.metal) / 2,
          mid = [p.x, baseH(s) + s.stem / 2, z],
          w = s.matchPost ? s.web : s.postWidth,
          key = s.matchPost ? 'web' : 'postWidth';
        body = handle('post-body', 'stem', 'Post height', mid, [0, 0.5, 0], 'move');
        out.push(handle('post-height', 'stem', 'Post height', [p.x, logoY(s), z], [0, 1, 0], 'move'));
        for (const sign of [-1, 1])
          out.push(
            handle(
              'post-width-' + sign,
              key,
              s.matchPost ? 'Linked post and web width' : 'Post width',
              add(mid, [(sign * w) / 2, 0, 0]),
              [sign * 0.5, 0, 0],
            ),
          );
        out.push(thicknessHandle(s, mid));
        lines.push([
          [p.x, baseH(s), z],
          [p.x, logoY(s), z],
        ]);
      } else if (selection.kind === 'wood') {
        if (!mesh(selection.id)) return null;
        const p = woodPoint(s, selection),
          back = selection.id.startsWith('back-'),
          key = back && !s.matchFaces ? 'backWood' : 'wood';
        if (s.logo === 'rp') {
          body = handle('logo-lift', 'stem', 'Lift logo / post height', p, [0, 1, 0], 'move');
          out.push(body);
        }
        out.push(...scaleHandles(s, p[2]));
        out.push(
          handle(
            'wood-thickness',
            key,
            s.matchFaces
              ? 'Linked front and back wood thickness'
              : back
                ? 'Back wood thickness'
                : 'Front wood thickness',
            p,
            [0, 0, back ? -1 : 1],
          ),
        );
        const sc = scaleHandles(s, p[2]);
        lines.push([sc[0].point, sc[1].point]);
      } else if (selection.kind === 'base') {
        if (s.logo !== 'rp' || !mesh(selection.id)) return null;
        const b = getBounds(selection.id),
          off = b.offset,
          top = selection.id !== 'base-bottom',
          p = basePoint(s, selection),
          key = top && !s.matchBase ? 'upperWood' : 'baseWood',
          factor = top && s.matchBase ? 2 : 1;
        body = handle(
          'base-thickness',
          key,
          s.matchBase ? 'Linked base slab thickness' : top ? 'Upper base thickness' : 'Lower base thickness',
          p,
          [0, factor, 0],
        );
        out.push(body);
        for (const sign of [-1, 1]) {
          out.push(
            handle(
              'base-width-' + sign,
              'baseWidth',
              'Base width',
              [(sign * s.baseWidth) / 2 + off[0], p[1], off[2]],
              [sign * 0.5, 0, 0],
            ),
          );
          out.push(
            handle(
              'base-depth-' + sign,
              'baseDepth',
              'Base depth',
              [off[0], p[1], (sign * s.baseDepth) / 2 + off[2]],
              [0, 0, sign * 0.5],
            ),
          );
        }
        const corners = [
          [-1, -1],
          [1, -1],
          [1, 1],
          [-1, 1],
        ].map(([x, z]) => [(x * s.baseWidth) / 2 + off[0], p[1], (z * s.baseDepth) / 2 + off[2]]);
        for (let i = 0; i < 4; i++) lines.push([corners[i], corners[(i + 1) % 4]]);
      } else {
        if (!mesh('metal')) return null;
        const p = [
          (selection.uv?.[0] ?? 0) * s.width,
          (selection.uv?.[1] ?? 0.5) * s.width + logoY(s),
          (frontSign() * s.metal) / 2,
        ];
        out.push(thicknessHandle(s, p));
        if (s.logo === 'motrpac') out.push(...scaleHandles(s, p[2]));
      }
      return { handles: out, guides: lines, body };
    }
    function descriptor(s) {
      const d = sourceDescriptor(s);
      if (!d) return null;
      const id =
          !selection || ['connector', 'post', 'core', 'web', 'metal'].includes(selection.kind) ? 'metal' : selection.id,
        m = mesh(id);
      if (!m?.inspectionTransform) return d;
      const converted = new Map(),
        h = (q) => {
          if (!q) return null;
          if (!converted.has(q))
            converted.set(q, {
              ...q,
              point: displayPoint(m, q.point),
              axis:
                m.displayTransform && global.DisplayModes
                  ? global.DisplayModes.axisForParameter(m, q.axis, q.key)
                  : displayAxis(m, q.axis),
            });
          return converted.get(q);
        };
      return {
        handles: d.handles.map(h),
        guides: d.guides.map((line) => line.map((p) => displayPoint(m, p))),
        body: h(d.body),
      };
    }
    function selectionAt(hit, s) {
      if (!hit) return null;
      const id = hit.source?.parentId || hit.id.replace(/-pocket$/, ''),
        point = sourcePoint(hit.source || mesh(id), hit.point);
      if (id === 'metal') {
        if (s.logo === 'rp') {
          let closest = null,
            score = Infinity;
          for (const c of connectors(s)) {
            const q = [point[0] - c.worldEntry[0], point[1] - c.worldEntry[1]],
              along = dot(q, c.outward),
              across = Math.abs(cross2(q, c.outward));
            if (along >= -0.15 && along <= c.gap + 0.15 && across <= s.web / 2 + 0.15 && across < score) {
              closest = c;
              score = across;
            }
          }
          if (closest) return { kind: 'connector', id: closest.id };
          const stems = global.LogoModel.rpPlan(s).stems,
            w = s.matchPost ? s.web : s.postWidth;
          for (let i = 0; i < stems.length; i++)
            if (
              Math.abs(point[0] - stems[i].x) <= w / 2 + 0.2 &&
              point[1] >= baseH(s) - 0.2 &&
              point[1] <= logoY(s) + 0.2
            )
              return { kind: 'post', id: 'post-' + i, index: i };
          const local = [point[0], point[1] - logoY(s)];
          for (const c of cores(s))
            if (
              (c.polygons || c.metalPolygons || (c.metalPolygon ? [c.metalPolygon] : [])).some((p) =>
                insideLoop(local, p),
              )
            )
              return {
                kind: 'core',
                id: 'core-' + c.componentIndex,
                index: c.componentIndex,
                part: ['left', 'main', 'small'][c.componentIndex],
              };
          for (const c of webs(s))
            if ((c.polygons || c.metalPolygons || []).some((p) => insideLoop(local, p)))
              return {
                kind: 'web',
                id: 'web-' + c.componentIndex,
                index: c.componentIndex,
                part: ['left', 'main', 'small'][c.componentIndex],
              };
        }
        return { kind: 'metal', id: 'metal', uv: [point[0] / s.width, (point[1] - logoY(s)) / s.width] };
      }
      if (/^(front|back)-\d+$/.test(id))
        return { kind: 'wood', id, uv: [point[0] / s.width, (point[1] - logoY(s)) / s.width] };
      if (id.startsWith('base-')) {
        const m = mesh(id),
          off = m?.sourceOffset || m?.offset || [0, 0, 0];
        return { kind: 'base', id, uv: [(point[0] - off[0]) / s.baseWidth, (point[2] - off[2]) / s.baseDepth] };
      }
      return null;
    }
    function projection(h) {
      const p = viewer.project(h.point);
      if (!p || !p.visible) return null;
      const q = viewer.project(add(h.point, h.axis)),
        v = q ? [q.x - p.x, q.y - p.y] : [0, 0],
        m = len(v),
        world = len(h.axis);
      let normalScale = 0;
      for (const axis of [
        [1, 0, 0],
        [0, 1, 0],
        [0, 0, 1],
      ]) {
        const b = viewer.project(add(h.point, axis));
        if (b) normalScale = Math.max(normalScale, Math.hypot(b.x - p.x, b.y - p.y));
      }
      const edgeOn = !Number.isFinite(m) || m < 0.025 || m < world * normalScale * 0.14;
      return { origin: p, vector: v, edgeOn };
    }
    function pointerIntent(e) {
      const priorTouch = touchMode,
        priorFocus = focusedHandle;
      keyboardIntent = false;
      focusedHandle = null;
      if (e.pointerType) touchMode = e.pointerType === 'touch' || e.pointerType === 'pen';
      return priorTouch !== touchMode || priorFocus !== null;
    }
    function cursorFor(h, p) {
      if (h.disabled || p?.edgeOn) return 'not-allowed';
      if (h.kind === 'move') return 'grab';
      const v = p?.vector || h.screen?.vector || [1, 0],
        angle = ((Math.atan2(v[1], v[0]) * 180) / Math.PI + 180) % 180;
      return ['ew-resize', 'nwse-resize', 'ns-resize', 'nesw-resize'][Math.round(angle / 45) % 4];
    }
    function activeHandle() {
      return drag?.handle.id || hoveredHandle || focusedHandle;
    }
    function clearHover() {
      if (hoveredHandle !== null) {
        hoveredHandle = null;
        renderOverlay();
      }
    }
    function handleAtPointer(e) {
      if (touchMode) return null;
      const r = rect(),
        p = [
          ((e.clientX - r.left) * (canvas.clientWidth || r.width)) / Math.max(1, r.width),
          ((e.clientY - r.top) * (canvas.clientHeight || r.height)) / Math.max(1, r.height),
        ];
      let nearest = null,
        distance = Infinity;
      for (const h of handles) {
        if (!h.screen || elements.get(h.id)?.hidden) continue;
        const a = h.screen.origin,
          b = [h.screen.x, h.screen.y],
          v = [b[0] - a.x, b[1] - a.y],
          t = clamp(((p[0] - a.x) * v[0] + (p[1] - a.y) * v[1]) / Math.max(1, dot(v, v)), 0, 1);
        // Hovering near an actual edge reveals its offset resize target and leader;
        // the narrow corridor keeps it visible while the mouse reaches the target.
        const d = Math.hypot(p[0] - a.x - t * v[0], p[1] - a.y - t * v[1]);
        if (d < 13 && d < distance - 1e-5) {
          nearest = h;
          distance = d;
        }
      }
      return nearest;
    }
    function ensureButton(h) {
      if (elements.has(h.id)) return elements.get(h.id);
      const b = make('button');
      b.type = 'button';
      b.className = 'direct-editor-handle';
      b.dataset.handle = h.id;
      b.setAttribute('data-kind', h.kind);
      b.style.touchAction = 'none';
      b.addEventListener('pointerenter', (e) => {
        if (!enabled || drag) return;
        pointerIntent(e);
        if (!touchMode) {
          hoveredHandle = h.id;
          renderOverlay();
        }
      });
      b.addEventListener('pointerleave', () => {
        if (hoveredHandle === h.id) clearHover();
      });
      b.addEventListener('focus', () => {
        if (keyboardIntent) {
          focusedHandle = h.id;
          renderOverlay();
        }
      });
      b.addEventListener('blur', () => {
        if (focusedHandle === h.id) {
          focusedHandle = null;
          renderOverlay();
        }
      });
      b.addEventListener('pointerdown', (e) => {
        if (!enabled || e.button > 0) return;
        let current = handles.find((q) => q.id === h.id);
        if (!current) return;
        pointerIntent(e);
        hoveredHandle = touchMode ? null : h.id;
        if (current.select) {
          selection = copy(current.select);
          refresh();
          current = handles.find((q) => q.id === h.id);
          if (!current) return;
        }
        e.preventDefault();
        e.stopPropagation();
        if (b.focus) b.focus({ preventScroll: true });
        if (start(current, e, true, b)) {
          if (b.setPointerCapture) b.setPointerCapture(e.pointerId);
        }
      });
      b.addEventListener('pointermove', (e) => {
        if (drag?.owner === b) {
          e.preventDefault();
          e.stopPropagation();
          move(e);
        }
      });
      b.addEventListener('pointerup', (e) => {
        if (drag?.owner === b && e.pointerId === drag.pointerId) {
          e.preventDefault();
          e.stopPropagation();
          finish(e);
          if (b.hasPointerCapture?.(e.pointerId)) b.releasePointerCapture(e.pointerId);
        }
      });
      b.addEventListener('pointercancel', (e) => {
        if (drag?.owner === b && e.pointerId === drag.pointerId) {
          e.stopPropagation();
          cancel();
        }
      });
      b.addEventListener('lostpointercapture', (e) => {
        if (drag?.owner === b && e.pointerId === drag.pointerId) cancel();
      });
      b.addEventListener('keydown', (e) => {
        keyboardIntent = true;
        focusedHandle = h.id;
        if (keyDown(e)) {
          e.stopPropagation();
          return;
        }
        if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)) return;
        const current = handles.find((q) => q.id === h.id);
        if (!current || current.disabled) return;
        e.preventDefault();
        e.stopPropagation();
        const before = copy(getState()),
          step = (current.unit === '%' ? 1 : 0.25) * (e.shiftKey ? 4 : 1),
          sign = e.key === 'ArrowLeft' || e.key === 'ArrowDown' ? -1 : 1;
        const bound = getLimits()[current.key] || { min: -Infinity, max: Infinity };
        onChange(current.key, clamp(before[current.key] + sign * step, bound.min, bound.max));
        record(before, getState());
        refresh();
      });
      overlay.appendChild(b);
      elements.set(h.id, b);
      return b;
    }
    function drawLine(i, a, b, leader = false) {
      let e = lineElements[i];
      if (!e) {
        e = make('line', true);
        svg.appendChild(e);
        lineElements[i] = e;
      }
      e.setAttribute('x1', String(a.x));
      e.setAttribute('y1', String(a.y));
      e.setAttribute('x2', String(b.x));
      e.setAttribute('y2', String(b.y));
      e.setAttribute('class', 'direct-editor-guide' + (leader ? ' leader' : ''));
      e.style.display = '';
    }
    function renderOverlay() {
      if (destroyed) return;
      overlay.hidden = !enabled;
      let lineIndex = 0;
      if (!enabled) {
        for (const b of elements.values()) b.hidden = true;
        return;
      }
      const used = new Set(),
        placed = [],
        s = getState(),
        w = canvas.clientWidth || 800,
        h = canvas.clientHeight || 600,
        active = activeHandle();
      overlay.classList.toggle('touch-handles', touchMode);
      overlay.classList.toggle('has-selection', !!selection);
      svg.setAttribute('viewBox', '0 0 ' + w + ' ' + h);
      svg.setAttribute('width', String(w));
      svg.setAttribute('height', String(h));
      // Keep the resting sculpture unobstructed. Only the active parameter's guide
      // appears, including on keyboard focus and throughout a captured drag.
      const activeParameter = handles.find((q) => q.id === active)?.key;
      if (active && activeParameter?.endsWith('Entry'))
        for (const [a, b] of guides.slice(0, 1)) {
          const p = viewer.project(a),
            q = viewer.project(b);
          if (p?.visible && q?.visible) drawLine(lineIndex++, p, q);
        }
      if (active && activeParameter === 'stem' && selection?.kind === 'post')
        for (const [a, b] of guides) {
          const p = viewer.project(a),
            q = viewer.project(b);
          if (p?.visible && q?.visible) drawLine(lineIndex++, p, q);
        }
      // Move handles sit on their bodies. Size handles have leader lines so their
      // touch targets remain distinct even on a narrow metal bridge.
      for (const handle of handles) {
        const b = ensureButton(handle),
          p = projection(handle);
        used.add(handle.id);
        if (!p) {
          b.hidden = true;
          handle.screen = null;
          continue;
        }
        if (!selection && handle.select) {
          const r = rect(),
            cx = p.origin.clientX ?? r.left + (p.origin.x * r.width) / (canvas.clientWidth || r.width),
            cy = p.origin.clientY ?? r.top + (p.origin.y * r.height) / (canvas.clientHeight || r.height);
          const visible = selectionAt(viewer.pick(cx, cy), s);
          if (visible?.kind !== 'connector' || visible.id !== handle.select.id) {
            b.hidden = true;
            handle.screen = null;
            continue;
          }
        }
        handle.disabled = p.edgeOn;
        const bounds = getLimits()[handle.key] || { min: -Infinity, max: Infinity };
        const value = s[handle.key],
          suffix = p.edgeOn ? ' · rotate to a 3D/side view to drag this axis' : '';
        b.setAttribute(
          'aria-label',
          handle.label + ' ' + formatValue(value, handle.unit, handle.key) + '. Drag or use arrow keys.' + suffix,
        );
        b.title = handle.label + ' · ' + formatValue(value, handle.unit, handle.key) + suffix;
        b.setAttribute('aria-disabled', String(p.edgeOn));
        b.dataset.parameter = handle.key;
        b.textContent = handle.kind === 'move' ? '✥' : handle.kind === 'angle' ? '∠' : '↔';
        b.hidden = false;
        let x = p.origin.x,
          y = p.origin.y;
        const direction = len(p.vector) > 0.001 ? unit(p.vector) : [0, -1];
        if (handle.kind === 'size' || handle.kind === 'angle') {
          x += direction[0] * 35;
          y += direction[1] * 35;
        }
        for (let pass = 0; pass < 5; pass++) {
          if (!placed.some((q) => Math.hypot(x - q.x, y - q.y) < 35)) break;
          x += direction[0] * 17 - direction[1] * (pass % 2 ? 10 : -10);
          y += direction[1] * 17 + direction[0] * (pass % 2 ? 10 : -10);
        }
        x = clamp(x, 22, Math.max(22, w - 22));
        y = clamp(y, 22, Math.max(22, h - 22));
        placed.push({ x, y });
        handle.screen = { x, y, origin: { x: p.origin.x, y: p.origin.y }, vector: p.vector.slice() };
        b.style.left = x + 'px';
        b.style.top = y + 'px';
        b.classList.toggle('is-dragging', drag?.handle.id === handle.id);
        b.classList.toggle('is-hovered', hoveredHandle === handle.id);
        b.classList.toggle('is-keyboard-focused', focusedHandle === handle.id);
        b.style.cursor = drag?.handle.id === handle.id ? 'grabbing' : cursorFor(handle, p);
        handle.revealed = !!((touchMode && selection) || active === handle.id);
        if ((handle.kind === 'size' || handle.kind === 'angle') && active === handle.id)
          drawLine(lineIndex++, p.origin, { x, y }, true);
      }
      for (const [id, b] of elements) if (!used.has(id)) b.hidden = true;
      for (let i = lineIndex; i < lineElements.length; i++) lineElements[i].style.display = 'none';
    }
    function refresh() {
      if (destroyed) return;
      const s = getState();
      if (s.logo !== lastLogo) {
        drag = null;
        selection = null;
        history = [];
        future = [];
        hoveredHandle = null;
        focusedHandle = null;
        lastLogo = s.logo;
      }
      let d = descriptor(s);
      if (!d) {
        selection = null;
        d = { handles: [], guides: [], body: null };
      }
      handles = d.handles;
      guides = d.guides;
      if (!handles.some((h) => h.id === hoveredHandle)) hoveredHandle = null;
      if (!handles.some((h) => h.id === focusedHandle)) focusedHandle = null;
      lastFrontSign = frontSign();
      renderOverlay();
      status();
    }
    function changed(before, after) {
      const out = {};
      for (const k of Object.keys(before))
        if (JSON.stringify(before[k]) !== JSON.stringify(after[k]))
          out[k] = { before: copy(before[k]), after: copy(after[k]) };
      return out;
    }
    function record(before, after) {
      const patch = changed(before, after);
      if (!Object.keys(patch).length) return;
      history.push({ logo: before.logo, patch });
      if (history.length > 40) history.shift();
      future = [];
    }
    function restorePatch(patch, side) {
      const now = copy(getState());
      for (const [k, v] of Object.entries(patch)) now[k] = copy(v[side]);
      onRestore(now);
    }
    function start(h, e, fromHandle = false, owner = null) {
      if (drag) return false;
      const p = projection(h);
      if (!p || p.edgeOn) {
        status({ hint: 'This axis is nearly edge-on. Rotate to a 3D, side, or top view before dragging it.' });
        return false;
      }
      if (config.onPauseSpin) config.onPauseSpin();
      viewer.setOptions({ spin: false });
      const r = rect();
      drag = {
        pointerId: e.pointerId,
        handle: { ...h },
        before: copy(getState()),
        startX: e.clientX,
        startY: e.clientY,
        screenScale: [
          (canvas.clientWidth || r.width) / Math.max(r.width, 1),
          (canvas.clientHeight || r.height) / Math.max(r.height, 1),
        ],
        vector: p.vector.slice(),
        moved: false,
        fromHandle,
        owner,
        limited: false,
      };
      canvas.style.cursor = 'grabbing';
      renderOverlay();
      status();
      return true;
    }
    function move(e) {
      if (!drag || e.pointerId !== drag.pointerId) return false;
      const dx = (e.clientX - drag.startX) * drag.screenScale[0],
        dy = (e.clientY - drag.startY) * drag.screenScale[1];
      if (!drag.moved && Math.hypot(dx, dy) < (e.pointerType === 'touch' ? 6 : 3)) return true;
      drag.moved = true;
      const axis = drag.vector,
        delta = (dx * axis[0] + dy * axis[1]) / Math.max(1e-12, dot(axis, axis));
      const key = drag.handle.key,
        raw = drag.before[key] + delta,
        bound = getLimits()[key] || { min: -Infinity, max: Infinity },
        value = clamp(raw, bound.min, bound.max);
      onChange(key, value);
      const actual = getState()[key];
      drag.limited = Math.abs(raw - actual) > 1e-5;
      refresh();
      return true;
    }
    function finish(e) {
      if (!drag || e.pointerId !== drag.pointerId) return false;
      const d = drag;
      drag = null;
      hoveredHandle = null;
      if (d.moved) record(d.before, getState());
      canvas.style.cursor = enabled ? 'crosshair' : 'grab';
      refresh();
      if (!touchMode && Number.isFinite(e.clientX) && Number.isFinite(e.clientY)) hover(e);
      return true;
    }
    function cancel() {
      if (!drag) return false;
      const d = drag;
      drag = null;
      hoveredHandle = null;
      if (getState().logo === d.before.logo) {
        const patch = changed(d.before, getState());
        if (Object.keys(patch).length) restorePatch(patch, 'before');
      }
      const captureOwner = d.owner || canvas;
      if (captureOwner.hasPointerCapture?.(d.pointerId)) captureOwner.releasePointerCapture(d.pointerId);
      canvas.style.cursor = enabled ? 'crosshair' : 'grab';
      refresh();
      return true;
    }
    function clearHistory() {
      if (drag) cancel();
      history = [];
      future = [];
      status();
    }
    function undo() {
      if (drag) cancel();
      const r = history.pop();
      if (!r) return false;
      if (r.logo !== getState().logo) {
        clearHistory();
        return false;
      }
      restorePatch(r.patch, 'before');
      future.push(r);
      refresh();
      return true;
    }
    function redo() {
      if (drag) cancel();
      const r = future.pop();
      if (!r) return false;
      if (r.logo !== getState().logo) {
        clearHistory();
        return false;
      }
      restorePatch(r.patch, 'after');
      history.push(r);
      refresh();
      return true;
    }
    function keyDown(e) {
      if (!enabled) return false;
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target?.tagName) || e.target?.isContentEditable) return false;
      if (e.key === 'Escape') {
        if (drag) cancel();
        else {
          selection = null;
          refresh();
        }
        e.preventDefault?.();
        return true;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.shiftKey ? redo() : undo();
        e.preventDefault?.();
        return true;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
        redo();
        e.preventDefault?.();
        return true;
      }
      if (drag && ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', '+', '-', '=', '_', 'f', 'F'].includes(e.key)) {
        e.preventDefault?.();
        return true;
      }
      return false;
    }
    function pointerDown(e) {
      if (!enabled || e.button > 0 || e.shiftKey) return false;
      if (drag) return true;
      pointerIntent(e);
      let target = handleAtPointer(e);
      if (target) {
        hoveredHandle = target.id;
        if (target.select) {
          selection = copy(target.select);
          refresh();
          target = handles.find((h) => h.id === target.id);
        }
        if (target) start(target, e, false);
        return true;
      }
      const hit = viewer.pick(e.clientX, e.clientY),
        sel = selectionAt(hit, getState());
      if (!sel) {
        selection = null;
        refresh();
        return false;
      }
      selection = sel;
      refresh();
      const d = descriptor(getState());
      if (d?.body) {
        start(d.body, e, false);
        return true;
      }
      return true; // Selecting a solid part must not accidentally rotate the camera.
    }
    function hover(e) {
      if (!enabled || drag) return;
      const intentChanged = pointerIntent(e);
      const nearest = handleAtPointer(e);
      const id = nearest?.id || null;
      if (id !== hoveredHandle || intentChanged) {
        hoveredHandle = id;
        renderOverlay();
      }
      if (nearest) {
        canvas.style.cursor = cursorFor(nearest);
        return;
      }
      const now = global.performance?.now ? global.performance.now() : Date.now();
      if (now - lastHover < 55) return;
      lastHover = now;
      const sel = selectionAt(viewer.pick(e.clientX, e.clientY), getState());
      canvas.style.cursor = sel
        ? sel.kind === 'metal' || (sel.kind === 'wood' && getState().logo === 'motrpac')
          ? 'pointer'
          : 'grab'
        : 'crosshair';
    }
    function setEnabled(on) {
      if (!on && drag) cancel();
      enabled = !!on;
      if (!on) {
        hoveredHandle = null;
        focusedHandle = null;
      }
      canvas.style.cursor = enabled ? 'crosshair' : 'grab';
      refresh();
    }
    function publicState() {
      return {
        enabled,
        selection: selection ? copy(selection) : null,
        dragging: !!drag?.moved,
        pending: !!drag,
        touchMode,
        canUndo: !!history.length,
        canRedo: !!future.length,
        handles: handles.map((h) => ({
          id: h.id,
          key: h.key,
          label: h.label,
          point: h.point.slice(),
          axis: h.axis.slice(),
          kind: h.kind,
          unit: h.unit,
          screen: h.screen ? copy(h.screen) : null,
          disabled: !!h.disabled,
          revealed: !!h.revealed,
        })),
      };
    }
    viewer.setInteractionHandlers({
      pointerDown,
      pointerMove: move,
      pointerUp: finish,
      pointerCancel: (e) => {
        if (drag && (!e || e.pointerId === drag.pointerId)) return cancel();
        return false;
      },
      hover,
      keyDown,
      isDragging: () => !!drag,
    });
    const off = viewer.onFrame
      ? viewer.onFrame(() => {
          if (frontSign() !== lastFrontSign) refresh();
          else renderOverlay();
        })
      : null;
    function visibility() {
      if (doc.hidden) {
        if (drag) cancel();
        clearHover();
      }
    }
    function blur() {
      if (drag) cancel();
      focusedHandle = null;
      clearHover();
      renderOverlay();
    }
    function keyboardNavigation(e) {
      if (e.key === 'Tab') keyboardIntent = true;
    }
    function pointerNavigation(e) {
      if (pointerIntent(e)) renderOverlay();
    }
    canvas.addEventListener?.('pointerleave', clearHover);
    doc.addEventListener?.('keydown', keyboardNavigation, true);
    doc.addEventListener?.('pointerdown', pointerNavigation, true);
    doc.addEventListener?.('visibilitychange', visibility);
    global.addEventListener?.('blur', blur);
    function destroy() {
      cancel();
      destroyed = true;
      off?.();
      viewer.setInteractionHandlers({});
      canvas.removeEventListener?.('pointerleave', clearHover);
      doc.removeEventListener?.('keydown', keyboardNavigation, true);
      doc.removeEventListener?.('pointerdown', pointerNavigation, true);
      doc.removeEventListener?.('visibilitychange', visibility);
      global.removeEventListener?.('blur', blur);
      overlay.replaceChildren();
    }
    refresh();
    return { setEnabled, refresh, undo, redo, cancel, clearHistory, getState: publicState, destroy };
  }
  global.DirectEditor = { create, version: '1.1.0' };
})(typeof window === 'undefined' ? globalThis : window);

/* Center-of-mass presentation. Screen overlays never alter or pick model geometry. */
(function (global) {
  'use strict';
  const NS = 'http://www.w3.org/2000/svg',
    FONT = 'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
  const COLORS = {
    com: '#c77716',
    comEdge: '#88500c',
    ground: '#267b76',
    outside: '#b64b37',
    stability: '#8c467d',
    reference: '#6c7770',
    paper: '#fffefa',
    ink: '#263630',
    shim: '#3b8fa6',
    metal: '#788287',
  };
  // This is a presentation offset only. MassProperties keeps the support plane
  // and the actual center-of-mass projection at their physical coordinates.
  const PROJECTION_OFFSET_MM = 6;
  const finitePoint = (p) => Array.isArray(p) && p.length === 3 && p.every(Number.isFinite);
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  let textContext;
  function labelWidth(text, size = 13) {
    if (textContext === undefined) {
      try {
        textContext = global.document?.createElement?.('canvas')?.getContext?.('2d') || null;
      } catch (_) {
        textContext = null;
      }
    }
    if (textContext) {
      textContext.font = '600 ' + size + 'px ' + FONT;
      const measured = textContext.measureText(text).width;
      // A non-rendering DOM shim may return arbitrary font metrics. Use a wider
      // portable estimate in that case; real browsers get their actual font width.
      if (Number.isFinite(measured) && measured > 0 && measured < text.length * size * 1.25) return measured + 18;
    }
    return text.length * size * 0.61 + 18;
  }
  function viewport(canvas) {
    const r = canvas.getBoundingClientRect?.() || {};
    return {
      width: Math.max(1, canvas.clientWidth || r.width || 800),
      height: Math.max(1, canvas.clientHeight || r.height || 600),
    };
  }
  function intersects(a, b, pad = 4) {
    return a.x < b.x + b.w + pad && a.x + a.w + pad > b.x && a.y < b.y + b.h + pad && a.y + a.h + pad > b.y;
  }
  function projectedPrimitives(
    viewer,
    canvas,
    balance,
    state,
    enabled = true,
    stability = null,
    showStability = false,
  ) {
    const { width, height } = viewport(canvas),
      items = [];
    const massOnly = balance?.analysisMode === 'mass-only',
      stabilityOn = !massOnly && !!showStability && stability?.valid === true;
    const active =
      (!!enabled || stabilityOn) &&
      ['assembled', 'stability'].includes(state?.view) &&
      !(Number(state.explode) > 0) &&
      balance?.valid !== false &&
      finitePoint(balance?.center) &&
      (massOnly || finitePoint(balance?.projection));
    if (!active) return { width, height, active: false, items };
    const project = (p) => {
      if (!finitePoint(p)) return null;
      const q = viewer.project(p);
      return q && Number.isFinite(q.x) && Number.isFinite(q.y) && q.depth > 0 && q.visible !== false ? q : null;
    };
    const point = (p) => [p.x, p.y],
      line = (a, b, style = {}) => items.push({ type: 'line', x1: a.x, y1: a.y, x2: b.x, y2: b.y, ...style });
    const support = massOnly ? {} : balance.support || {},
      supportY = Number.isFinite(support.y) ? support.y : balance.projection?.[1];
    const offsetMm = !massOnly && state?.logo === 'rp' ? PROJECTION_OFFSET_MM : 0,
      displayY = supportY - offsetMm;
    const displayPoint = (p) => (finitePoint(p) ? [p[0], displayY, p[2]] : null);
    const groundWorld = massOnly ? null : displayPoint(balance.projection),
      com = project(balance.center),
      ground = groundWorld ? project(groundWorld) : null;
    const projectionDisplay = massOnly
      ? null
      : {
          offsetMm,
          supportY,
          displayY,
          description:
            'Ground projection and support outline are displayed ' +
            offsetMm +
            ' mm below the physical contact plane for visibility. Tipping calculations use the actual contact plane.',
        };
    const tint = Number(balance.minEdgeMm) < 0 ? COLORS.outside : COLORS.ground;
    const projected = (support.outline || []).map((p) => project([p[0], displayY, p[1]]));
    // Suppress an incomplete outline if it crosses the camera clipping volume.
    // This also prevents an offscreen or behind-camera vertex drawing a giant polygon.
    if (projected.length >= 3 && projected.every(Boolean))
      items.push({
        type: 'polygon',
        points: projected.map(point),
        fill: tint,
        fillOpacity: 0.065,
        stroke: tint,
        strokeOpacity: 0.65,
        lineWidth: 1.4,
        role: 'support-outline',
      });
    const reference = Array.isArray(support.center) ? project([support.center[0], displayY, support.center[1]]) : null;
    const edge = massOnly ? null : project(displayPoint(balance.closestEdgePoint));
    if (enabled && !stabilityOn && ground && edge && Math.hypot(ground.x - edge.x, ground.y - edge.y) > 10) {
      line(ground, edge, { stroke: tint, lineWidth: 1.25, dash: [3, 3], opacity: 0.7, role: 'nearest-edge' });
      items.push({ type: 'circle', cx: edge.x, cy: edge.y, r: 2.5, fill: tint, role: 'nearest-edge-point' });
    }
    if (enabled && reference && (!ground || Math.hypot(reference.x - ground.x, reference.y - ground.y) > 13)) {
      line(
        { x: reference.x - 5, y: reference.y },
        { x: reference.x + 5, y: reference.y },
        { stroke: COLORS.reference, lineWidth: 1.4, opacity: 0.8, role: 'footprint-center' },
      );
      line(
        { x: reference.x, y: reference.y - 5 },
        { x: reference.x, y: reference.y + 5 },
        { stroke: COLORS.reference, lineWidth: 1.4, opacity: 0.8, role: 'footprint-center' },
      );
    }
    const merged = enabled && com && ground && Math.hypot(com.x - ground.x, com.y - ground.y) < 18;
    if (enabled && com && ground && !merged)
      line(com, ground, { stroke: COLORS.comEdge, lineWidth: 1.6, dash: [5, 4], opacity: 0.8, role: 'gravity-line' });
    if (enabled && ground)
      items.push({
        type: 'circle',
        cx: ground.x,
        cy: ground.y,
        r: merged ? 10 : 6.5,
        fill: COLORS.paper,
        fillOpacity: 0.8,
        stroke: tint,
        lineWidth: 2,
        role: 'ground-projection',
      });
    if (enabled && ground && !merged)
      items.push({ type: 'circle', cx: ground.x, cy: ground.y, r: 2.2, fill: tint, role: 'ground-center' });
    if (enabled && com) {
      items.push({
        type: 'circle',
        cx: com.x,
        cy: com.y,
        r: 7.5,
        fill: COLORS.paper,
        fillOpacity: 0.96,
        stroke: COLORS.comEdge,
        lineWidth: 1.6,
        role: 'com-marker',
      });
      items.push({ type: 'circle', cx: com.x, cy: com.y, r: 4.4, fill: COLORS.com, role: 'com-center' });
    }
    let forceLabel = null,
      groundLabelLeft = false;
    if (stabilityOn) {
      const segment = stability.edge?.map((p) => project([p[0], displayY, p[1]]));
      if (segment?.length === 2 && segment.every(Boolean)) {
        line(segment[0], segment[1], { stroke: COLORS.paper, lineWidth: 5.5, opacity: 0.9, role: 'tipping-edge-halo' });
        line(segment[0], segment[1], { stroke: COLORS.stability, lineWidth: 3, role: 'tipping-edge' });
      }
      const direction = stability.direction,
        anchor = ground;
      if (anchor && finitePoint(direction)) {
        const q = project(groundWorld.map((v, i) => v + direction[i] * 5));
        if (q) {
          const length = Math.hypot(q.x - anchor.x, q.y - anchor.y);
          if (length > 1e-5) {
            const ux = (q.x - anchor.x) / length,
              uy = (q.y - anchor.y) / length;
            // Fixed screen length communicates direction only; it is not a force scale
            // or a depiction of where a finger touches the sculpture.
            const a = { x: anchor.x + ux * 13, y: anchor.y + uy * 13 },
              b = { x: anchor.x + ux * 53, y: anchor.y + uy * 53 };
            if (b.x >= 7 && b.x <= width - 7 && b.y >= 7 && b.y <= height - 7) {
              line(a, b, { stroke: COLORS.paper, lineWidth: 5, opacity: 0.9, role: 'push-direction-halo' });
              line(a, b, { stroke: COLORS.stability, lineWidth: 2.5, role: 'push-direction' });
              items.push({
                type: 'polygon',
                points: [
                  [b.x, b.y],
                  [b.x - ux * 8 - uy * 4.5, b.y - uy * 8 + ux * 4.5],
                  [b.x - ux * 8 + uy * 4.5, b.y - uy * 8 - ux * 4.5],
                ],
                fill: COLORS.stability,
                role: 'push-arrowhead',
              });
              forceLabel = b;
              groundLabelLeft = b.x >= anchor.x;
            }
          }
        }
      }
      if (!forceLabel && segment?.length === 2 && segment.every(Boolean))
        forceLabel = { x: (segment[0].x + segment[1].x) / 2, y: (segment[0].y + segment[1].y) / 2 };
    }
    const labels = [];
    function label(text, p, color, preferBelow = false, role, preferLeft = false) {
      if (!p) return;
      const fontSize = 13,
        w = Math.min(width - 12, Math.max(52, labelWidth(text, fontSize))),
        h = 24,
        pad = 6;
      const primaryX = preferLeft ? p.x - w - 13 : p.x + 13,
        secondaryX = preferLeft ? p.x + 13 : p.x - w - 13;
      const candidates = preferBelow
        ? [
            [primaryX, p.y + 12],
            [primaryX, p.y - h - 12],
            [secondaryX, p.y + 12],
            [secondaryX, p.y - h - 12],
          ]
        : [
            [primaryX, p.y - h - 12],
            [primaryX, p.y + 12],
            [secondaryX, p.y - h - 12],
            [secondaryX, p.y + 12],
          ];
      const boxes = candidates.map(([x, y]) => ({
        x: clamp(x, pad, Math.max(pad, width - w - pad)),
        y: clamp(y, pad, Math.max(pad, height - h - pad)),
        w,
        h,
      }));
      const box = boxes.find((b) => !labels.some((old) => intersects(b, old))) || boxes[0];
      labels.push(box);
      items.push({
        type: 'rect',
        x: box.x,
        y: box.y,
        w,
        h,
        r: 4,
        fill: COLORS.paper,
        fillOpacity: 0.94,
        stroke: color,
        strokeOpacity: 0.5,
        lineWidth: 1,
        role: role + '-background',
      });
      items.push({ type: 'text', x: box.x + 8, y: box.y + 16.5, text, fontSize, fontWeight: 600, fill: color, role });
    }
    if (merged) label('CoM + ground projection', com, COLORS.comEdge, false, 'combined-label');
    else if (enabled) {
      label('Center of mass', com, COLORS.comEdge, false, 'com-label');
      label('Ground projection', ground, tint, true, 'ground-label', stabilityOn && groundLabelLeft);
    }
    if (forceLabel) {
      const value = stability.tipForceN,
        text =
          state.view === 'stability' && Number.isFinite(stability.idealTiltDeg)
            ? 'Tilt ≈ ' + Number(stability.idealTiltDeg.toFixed(1)) + '° · weakest'
            : Number.isFinite(value)
              ? 'Tip ≈ ' +
                Number(value.toPrecision(3)) +
                ' N' +
                (stability.firstMotion === 'slide' ? ' · slides first' : '')
              : 'Push direction';
      label(text, forceLabel, COLORS.stability, true, 'stability-label');
    }
    return { width, height, active: true, items, projectionDisplay };
  }
  function renderSvg(svg, frame) {
    const doc = svg.ownerDocument || global.document;
    svg.setAttribute('viewBox', '0 0 ' + frame.width + ' ' + frame.height);
    svg.replaceChildren();
    for (const item of frame.items) {
      const node = doc.createElementNS(
        NS,
        item.type === 'polygon' ? 'polygon' : item.type === 'polyline' ? 'polyline' : item.type,
      );
      const attrs = {};
      if (item.type === 'line') Object.assign(attrs, { x1: item.x1, y1: item.y1, x2: item.x2, y2: item.y2 });
      if (item.type === 'circle') Object.assign(attrs, { cx: item.cx, cy: item.cy, r: item.r });
      if (item.type === 'rect')
        Object.assign(attrs, { x: item.x, y: item.y, width: item.w, height: item.h, rx: item.r || 0 });
      if (item.points) attrs.points = item.points.map((p) => p.join(',')).join(' ');
      if (item.type === 'text') {
        Object.assign(attrs, {
          x: item.x,
          y: item.y,
          'font-family': FONT,
          'font-size': item.fontSize || 13,
          'font-weight': item.fontWeight || 400,
          'text-anchor': item.anchor || 'start',
        });
        node.textContent = item.text;
      }
      attrs.fill = item.fill || 'none';
      if (item.stroke) attrs.stroke = item.stroke;
      if (item.lineWidth) attrs['stroke-width'] = item.lineWidth;
      if (item.fillOpacity != null) attrs['fill-opacity'] = item.fillOpacity;
      if (item.strokeOpacity != null) attrs['stroke-opacity'] = item.strokeOpacity;
      if (item.opacity != null) attrs.opacity = item.opacity;
      if (item.dash) attrs['stroke-dasharray'] = item.dash.join(' ');
      if (item.role) attrs['data-balance-role'] = item.role;
      attrs['stroke-linecap'] = 'round';
      attrs['stroke-linejoin'] = 'round';
      for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, String(v));
      svg.appendChild(node);
    }
  }
  function roundedRect(ctx, x, y, w, h, r) {
    r = Math.min(r, w / 2, h / 2);
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
  }
  function drawPrimitives(ctx, frame, width = frame.width, height = frame.height) {
    if (!ctx || !frame.items.length) return 0;
    ctx.save();
    ctx.scale(width / frame.width, height / frame.height);
    for (const item of frame.items) {
      ctx.save();
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.lineWidth = item.lineWidth || 1;
      ctx.setLineDash?.(item.dash || []);
      if (item.type === 'text') {
        ctx.globalAlpha = (item.opacity ?? 1) * (item.fillOpacity ?? 1);
        ctx.fillStyle = item.fill || COLORS.ink;
        ctx.font = (item.fontWeight || 400) + ' ' + (item.fontSize || 13) + 'px ' + FONT;
        ctx.textAlign = item.anchor === 'middle' ? 'center' : item.anchor === 'end' ? 'right' : 'left';
        ctx.textBaseline = 'alphabetic';
        ctx.fillText(item.text, item.x, item.y);
        ctx.restore();
        continue;
      }
      ctx.beginPath();
      if (item.type === 'line') {
        ctx.moveTo(item.x1, item.y1);
        ctx.lineTo(item.x2, item.y2);
      } else if (item.type === 'circle') ctx.arc(item.cx, item.cy, item.r, 0, 2 * Math.PI);
      else if (item.type === 'rect') roundedRect(ctx, item.x, item.y, item.w, item.h, item.r || 0);
      else if (item.points?.length) {
        ctx.moveTo(...item.points[0]);
        for (const p of item.points.slice(1)) ctx.lineTo(...p);
        if (item.type === 'polygon') ctx.closePath();
      }
      if (item.fill && item.fill !== 'none') {
        ctx.globalAlpha = (item.opacity ?? 1) * (item.fillOpacity ?? 1);
        ctx.fillStyle = item.fill;
        ctx.fill();
      }
      if (item.stroke) {
        ctx.globalAlpha = (item.opacity ?? 1) * (item.strokeOpacity ?? 1);
        ctx.strokeStyle = item.stroke;
        ctx.stroke();
      }
      ctx.restore();
    }
    ctx.restore();
    return frame.items.length;
  }
  function create({ viewer, canvas, overlay }) {
    let data = { enabled: false, balance: null, state: null, stability: null, showStability: false },
      destroyed = false,
      lastSignature = '';
    Object.assign(overlay.style, {
      position: 'absolute',
      inset: '0',
      width: '100%',
      height: '100%',
      pointerEvents: 'none',
      overflow: 'hidden',
      zIndex: '3',
    });
    overlay.setAttribute('pointer-events', 'none');
    overlay.setAttribute('focusable', 'false');
    overlay.setAttribute('role', 'img');
    overlay.setAttribute(
      'aria-label',
      'Estimated center of mass, ground projection and optional horizontal-push tipping direction within the support footprint. The RP projection plane is displayed ' +
        PROJECTION_OFFSET_MM +
        ' millimetres below the physical contact plane for visibility; calculations use the actual contact plane.',
    );
    function frame() {
      return projectedPrimitives(
        viewer,
        canvas,
        data.balance,
        data.state,
        data.enabled,
        data.stability,
        data.showStability,
      );
    }
    function refresh() {
      if (destroyed) return;
      const next = frame();
      overlay.style.display = next.active ? '' : 'none';
      overlay.setAttribute('aria-hidden', String(!next.active));
      const signature = JSON.stringify(next);
      if (signature !== lastSignature) {
        renderSvg(overlay, next);
        lastSignature = signature;
      }
    }
    const off = viewer.onFrame?.(refresh);
    refresh();
    return {
      setData(next) {
        data = { ...data, ...next };
        refresh();
      },
      refresh,
      getPrimitives() {
        return frame();
      },
      drawToCanvas(ctx, width, height) {
        return drawPrimitives(ctx, frame(), width, height);
      },
      destroy() {
        destroyed = true;
        off?.();
        overlay.replaceChildren();
        overlay.style.display = 'none';
      },
    };
  }
  function jointPrimitives(state, options = {}) {
    const width = 280,
      height = 254,
      items = [],
      s = state || {},
      number = (key, fallback) => (Number.isFinite(s[key]) ? s[key] : fallback);
    const bottom = number('baseWood', 12.7),
      top = s.matchBase !== false ? bottom : number('upperWood', 12.7),
      metal = number('metal', 6.35),
      rail = number('railHeight', 12.7),
      side = Math.max(0, number('clearance', 0.15)),
      vertical = Math.max(0, number('depthAllowance', 0.15)),
      depth = (rail + vertical) / 2;
    const dimensions = {
      bottomThicknessMm: bottom,
      topThicknessMm: top,
      metalThicknessMm: metal,
      railHeightMm: rail,
      pocketWidthMm: metal + 2 * side,
      pocketHeightMm: rail + vertical,
      sideShimNominalMm: side,
      verticalShimEachNominalMm: vertical / 2,
      lowerCoverMm: bottom - depth,
      upperCoverMm: top - depth,
    };
    if (s.logo === 'motrpac') return { width, height, items, dimensions, active: false };
    const valid = bottom > 0 && top > 0 && metal > 0 && rail > 0 && depth <= Math.min(bottom, top);
    if (!valid) {
      items.push({
        type: 'text',
        x: 14,
        y: 35,
        text: 'The rail recess needs thicker slabs.',
        fontSize: 12,
        fill: COLORS.outside,
      });
      return { width, height, items, dimensions, active: true, valid: false };
    }
    const total = bottom + top,
      span = Math.max(metal + 2 * side + 10, Math.min(30, number('baseDepth', 66))),
      scale = Math.min(152 / total, 174 / span),
      center = 140,
      baseY = 184;
    const X = (z) => center + z * scale,
      Y = (y) => baseY - y * scale,
      outline = (points, fill, role) =>
        items.push({
          type: 'polygon',
          points: points.map(([z, y]) => [X(z), Y(y)]),
          fill,
          stroke: '#614d38',
          strokeOpacity: 0.65,
          lineWidth: 0.8,
          role,
        });
    const color = (id) => {
      const key = global.LogoModel?.resolveWood?.(s, id) || s.baseType || 'beech',
        c = global.LogoModel?.woods?.[key]?.color || [0.81, 0.65, 0.46];
      return 'rgb(' + c.map((v) => Math.round(v * 255)).join(',') + ')';
    };
    const left = -span / 2,
      right = span / 2,
      pocket = (metal + 2 * side) / 2;
    outline(
      [
        [left, 0],
        [right, 0],
        [right, bottom],
        [pocket, bottom],
        [pocket, bottom - depth],
        [-pocket, bottom - depth],
        [-pocket, bottom],
        [left, bottom],
      ],
      color('base-bottom'),
      'section-lower-wood',
    );
    outline(
      [
        [left, bottom],
        [-pocket, bottom],
        [-pocket, bottom + depth],
        [pocket, bottom + depth],
        [pocket, bottom],
        [right, bottom],
        [right, total],
        [left, total],
      ],
      color('base-top'),
      'section-upper-wood',
    );
    const rect = (z0, y0, z1, y1, fill, role) =>
      items.push({ type: 'rect', x: X(z0), y: Y(y1), w: (z1 - z0) * scale, h: (y1 - y0) * scale, fill, role });
    rect(-metal / 2, bottom - rail / 2, metal / 2, bottom + rail / 2, COLORS.metal, 'section-metal');
    const shimPlan = options.shimPlan || global.BaseShims?.plan(s, options),
      planned = (id) => (shimPlan?.valid ? shimPlan.groups.find((g) => g.id === id)?.filledMm || 0 : 0);
    if (options.showShims !== false) {
      const left = Math.min(side, planned('back')),
        right = Math.min(side, planned('front')),
        below = Math.min(vertical / 2, planned('bottom')),
        above = Math.min(vertical / 2, planned('top'));
      if (left > 0)
        rect(-metal / 2 - left, bottom - rail / 2, -metal / 2, bottom + rail / 2, COLORS.shim, 'section-left-shim');
      if (right > 0)
        rect(metal / 2, bottom - rail / 2, metal / 2 + right, bottom + rail / 2, COLORS.shim, 'section-right-shim');
      if (below > 0)
        rect(-metal / 2, bottom - rail / 2 - below, metal / 2, bottom - rail / 2, COLORS.shim, 'section-bottom-shim');
      if (above > 0)
        rect(-metal / 2, bottom + rail / 2, metal / 2, bottom + rail / 2 + above, COLORS.shim, 'section-top-shim');
    }
    const text = (x, y, value, extra = {}) =>
      items.push({ type: 'text', x, y, text: value, fontSize: 12, fill: COLORS.ink, ...extra });
    text(140, 15, 'Covered rail · cropped section', { anchor: 'middle', fontWeight: 600 });
    const upperY = Y(bottom + top * 0.6),
      lowerY = Y(bottom * 0.35),
      rightX = X(right);
    // Labels and leader lines are outside the cropped wood so the narrow gap is legible.
    text(5, upperY, 'Upper');
    text(5, upperY + 14, 'wood');
    text(5, lowerY, 'Lower');
    text(5, lowerY + 14, 'wood');
    for (const y of [upperY, lowerY])
      items.push({ type: 'line', x1: 41, y1: y - 4, x2: X(left) - 3, y2: y - 4, stroke: '#847565', lineWidth: 0.8 });
    const seamY = Y(bottom);
    text(226, seamY - 3, 'Metal');
    items.push({
      type: 'line',
      x1: X(metal / 2) - 1,
      y1: seamY,
      x2: 220,
      y2: seamY,
      stroke: COLORS.metal,
      lineWidth: 1,
    });
    // Edge breaks show that this is not the full front-to-back depth of the base.
    for (const x of [X(left), rightX])
      for (const y of [upperY - 10, lowerY - 10])
        items.push({
          type: 'polyline',
          points: [
            [x - 2, y - 4],
            [x + 2, y],
            [x - 2, y + 4],
            [x + 2, y + 8],
          ],
          stroke: '#fffefa',
          lineWidth: 2.4,
        });
    const format = options.formatLength || options.formatDimension || ((n) => Number(n.toFixed(3)) + ' mm');
    text(140, 205, 'Steel thickness ' + format(metal), { anchor: 'middle' });
    text(140, 222, 'Rail height ' + format(rail), { anchor: 'middle' });
    items.push({ type: 'rect', x: 16, y: 238, w: 9, h: 9, fill: COLORS.shim });
    text(
      31,
      247,
      options.showShims === false
        ? 'Shim display hidden'
        : shimPlan?.totalPieces
          ? 'Blue: planned stock thickness'
          : 'No shim pieces planned',
      { fontSize: 11.5 },
    );
    return {
      width,
      height,
      items,
      dimensions,
      active: true,
      valid: true,
      description:
        'Cross-section through a covered rail pad station. Blue shows the selected stock layers at actual thickness; unfilled clearance remains. This is a nominal planning estimate; fit the actual cut parts.',
    };
  }
  function drawJointSection(svg, state, options = {}) {
    const next = jointPrimitives(state, options);
    svg.setAttribute('role', 'img');
    svg.setAttribute('aria-label', next.description || 'RP base rail cross-section');
    svg.style.pointerEvents = 'none';
    svg.style.display = next.active ? '' : 'none';
    renderSvg(svg, next);
    return next;
  }
  global.BalanceView = {
    create,
    projectedPrimitives,
    drawPrimitives,
    jointPrimitives,
    drawJointSection,
    colors: COLORS,
    projectionOffsetMm: PROJECTION_OFFSET_MM,
  };
})(typeof window === 'undefined' ? globalThis : window);
