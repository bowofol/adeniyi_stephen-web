/*
 * 3D scenes: real WebGL meshes, no libraries.
 *
 * Every <canvas data-scene="hero|contact"> gets its own small scene:
 *   hero    a glossy torus knot with orbiting spheres and a thin ring
 *   contact three linked rings
 *
 * Colours live in COLORS below. Scenes turn with the pointer and the scroll
 * position, pause when off screen, and draw one still frame for visitors who
 * prefer reduced motion. Without WebGL the CSS fallback stays visible.
 */
(() => {
  "use strict";

  const COLORS = {
    gold: [0.86, 0.62, 0.25],
    black: [0.035, 0.034, 0.032],
    bronze: [0.45, 0.28, 0.1],
    ivory: [0.93, 0.92, 0.87],
  };

  const motionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
  const TAU = Math.PI * 2;

  /* ---------- Vector and matrix helpers (column-major) ---------- */
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const unit = (a) => {
    const l = Math.hypot(a[0], a[1], a[2]) || 1;
    return [a[0] / l, a[1] / l, a[2] / l];
  };

  function multiply(a, b) {
    const out = new Float32Array(16);
    for (let c = 0; c < 4; c++) {
      for (let r = 0; r < 4; r++) {
        for (let k = 0; k < 4; k++) out[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k];
      }
    }
    return out;
  }

  // Rotate (x, then y, then z), scale evenly, then move
  function model(pos, rot, scale) {
    const [sx, sy, sz] = rot.map(Math.sin);
    const [cx, cy, cz] = rot.map(Math.cos);
    return new Float32Array([
      cz * cy * scale, sz * cy * scale, -sy * scale, 0,
      (cz * sy * sx - sz * cx) * scale, (sz * sy * sx + cz * cx) * scale, cy * sx * scale, 0,
      (cz * sy * cx + sz * sx) * scale, (sz * sy * cx - cz * sx) * scale, cy * cx * scale, 0,
      pos[0], pos[1], pos[2], 1,
    ]);
  }

  /* ---------- Geometry: position (3), normal (3), position along shape (1) ---------- */
  function tube(curve, segments, sides, radius) {
    const verts = [];
    const index = [];
    const at = (i) => curve((i / segments) * TAU);
    const tangent = (i) => unit(sub(at(i + 0.5), at(i - 0.5)));

    // Carry one frame along the curve, then spread the leftover twist evenly
    let normal = unit(cross(tangent(0), [0.13, 0.31, 0.94]));
    const first = normal;
    const frames = [];
    for (let i = 0; i <= segments; i++) {
      const t = tangent(i);
      const d = dot(normal, t);
      normal = unit([normal[0] - t[0] * d, normal[1] - t[1] * d, normal[2] - t[2] * d]);
      frames.push({ n: normal, b: cross(t, normal) });
    }
    const end = frames[segments];
    const twist = Math.atan2(dot(first, end.b), dot(first, end.n));

    for (let i = 0; i <= segments; i++) {
      const p = at(i);
      const { n, b } = frames[i];
      const offset = (twist * i) / segments;
      for (let j = 0; j <= sides; j++) {
        const a = (j / sides) * TAU + offset;
        const c = Math.cos(a);
        const s = Math.sin(a);
        const dir = [n[0] * c + b[0] * s, n[1] * c + b[1] * s, n[2] * c + b[2] * s];
        verts.push(p[0] + dir[0] * radius, p[1] + dir[1] * radius, p[2] + dir[2] * radius, ...dir, i / segments);
      }
    }
    return { verts, index: grid(index, segments, sides) };
  }

  function sphere(segments, rings) {
    const verts = [];
    for (let i = 0; i <= segments; i++) {
      for (let j = 0; j <= rings; j++) {
        const a = (i / segments) * TAU;
        const b = (j / rings) * Math.PI;
        const d = [Math.sin(b) * Math.cos(a), Math.cos(b), Math.sin(b) * Math.sin(a)];
        verts.push(...d, ...d, j / rings);
      }
    }
    return { verts, index: grid([], segments, rings) };
  }

  function grid(index, rows, cols) {
    for (let i = 0; i < rows; i++) {
      for (let j = 0; j < cols; j++) {
        const a = i * (cols + 1) + j;
        const b = a + cols + 1;
        index.push(a, b, a + 1, b, b + 1, a + 1);
      }
    }
    return index;
  }

  const circle = (t) => [Math.cos(t), Math.sin(t), 0];
  const knot = (t) => {
    const r = 1 + 0.42 * Math.cos(3 * t);
    return [r * Math.cos(2 * t), r * Math.sin(2 * t), 0.58 * Math.sin(3 * t)];
  };

  const SHAPES = {
    knot: () => tube(knot, 260, 32, 0.29),
    ring: () => tube(circle, 120, 12, 0.012),
    link: () => tube(circle, 110, 32, 0.27),
    ball: () => sphere(40, 28),
  };

  /* ---------- Shaders ---------- */
  const VERT = `
    attribute vec3 aPos;
    attribute vec3 aNormal;
    attribute float aT;
    uniform mat4 uModel;
    uniform mat4 uView;
    varying vec3 vPos;
    varying vec3 vNormal;
    varying float vT;
    void main() {
      vec4 world = uModel * vec4(aPos, 1.0);
      vPos = world.xyz;
      vNormal = mat3(uModel) * aNormal;
      vT = aT;
      gl_Position = uView * world;
    }
  `;

  const FRAG = `
    precision highp float;
    uniform vec3 uEye;
    uniform vec3 uColorA;
    uniform vec3 uColorB;
    uniform float uFlow;
    varying vec3 vPos;
    varying vec3 vNormal;
    varying float vT;

    // A small studio: dark room, white softbox, ivory and gold side lights
    vec3 studio(vec3 d) {
      vec3 col = mix(vec3(0.02), vec3(0.24, 0.21, 0.16), smoothstep(-0.8, 1.0, d.y));
      float key = dot(d, normalize(vec3(-0.5, 0.75, 0.55)));
      col += vec3(1.0) * (1.5 * smoothstep(0.84, 0.93, key) + 0.18 * smoothstep(0.2, 1.0, key));
      col += vec3(0.95, 0.92, 0.84) * 0.8 * smoothstep(0.24, 0.04, abs(d.x + 0.85)) * smoothstep(-0.6, 0.3, d.y);
      col += vec3(1.0, 0.76, 0.38) * 1.1 * smoothstep(0.7, 0.96, dot(d, normalize(vec3(0.9, -0.25, 0.35))));
      return col;
    }

    void main() {
      vec3 n = normalize(vNormal);
      vec3 v = normalize(uEye - vPos);
      float facing = max(dot(n, v), 0.0);

      vec3 base = mix(uColorA, uColorB, smoothstep(0.2, 0.8, 0.5 + 0.5 * sin((vT + uFlow) * 6.28318)));
      float key = max(dot(n, normalize(vec3(-0.5, 0.75, 0.55))), 0.0);
      float fill = 0.5 + 0.5 * n.y;
      vec3 col = base * (0.24 + 0.85 * key + 0.28 * fill);
      col += base * vec3(1.0, 0.86, 0.6) * pow(1.0 - facing, 3.0) * 0.8;

      float fresnel = 0.07 + 0.75 * pow(1.0 - facing, 4.0);
      col = mix(col, studio(reflect(-v, n)), fresnel);
      col += studio(reflect(-v, n)) * mix(vec3(0.16), base, 0.5) * 0.6;

      // Parts further away sink slightly into the black background
      col = mix(col, vec3(0.03, 0.028, 0.024), smoothstep(5.2, 8.5, length(uEye - vPos)) * 0.55);
      gl_FragColor = vec4(min(col, 1.0), 1.0);
    }
  `;

  /* ---------- What is in each scene at time t ---------- */
  const SCENES = {
    hero: {
      shapes: ["knot", "ball", "ring"],
      parts(t) {
        const { gold, black, bronze, ivory } = COLORS;
        const orbit = (speed, phase, radius, tilt) => {
          const a = t * speed + phase;
          return [Math.cos(a) * radius, Math.sin(a) * radius * tilt + Math.sin(t * 0.6 + phase) * 0.08, Math.sin(a) * radius * 0.85];
        };
        return [
          { shape: "knot", m: model([0, 0, 0], [0.35 + Math.sin(t * 0.25) * 0.12, t * 0.22, 0.25], 0.98), a: black, b: gold, flow: t * 0.02 },
          { shape: "ring", m: model([0, 0, 0], [1.28, 0.28, t * 0.05], 1.95), a: gold, b: ivory },
          { shape: "ball", m: model(orbit(0.34, 0.4, 1.95, 0.3), [0, 0, 0], 0.17), a: gold, b: gold },
          { shape: "ball", m: model(orbit(0.34, 2.7, 1.95, 0.3), [0, 0, 0], 0.1), a: ivory, b: ivory },
          { shape: "ball", m: model([-1.5, 1.22 + Math.sin(t * 0.7) * 0.07, -0.5], [0, 0, 0], 0.24), a: bronze, b: gold },
          { shape: "ball", m: model([1.45, -1.35 + Math.sin(t * 0.6 + 2) * 0.07, 0.1], [0, 0, 0], 0.13), a: ivory, b: gold },
        ];
      },
    },
    contact: {
      shapes: ["link", "ball"],
      parts(t) {
        const { gold, black, ivory } = COLORS;
        const sway = Math.sin(t * 0.5) * 0.12;
        return [
          { shape: "link", m: model([-0.92, 0.62, 0], [0.5 + sway, 0.3, 0.2], 0.8), a: gold, b: gold },
          { shape: "link", m: model([0, 0, 0], [0.4, 1.35 + sway, 0.5], 0.8), a: ivory, b: ivory },
          { shape: "link", m: model([0.92, -0.62, 0], [0.6 - sway, 0.25, 0.1], 0.8), a: black, b: black },
          { shape: "ball", m: model([1.25, 1.1 + Math.sin(t * 0.8) * 0.08, 0.2], [0, 0, 0], 0.2), a: gold, b: gold },
          { shape: "ball", m: model([-1.3, -1.0 + Math.sin(t * 0.7 + 1) * 0.08, 0.2], [0, 0, 0], 0.13), a: ivory, b: ivory },
        ];
      },
    },
  };

  /* ---------- Shared pointer, -1 to 1 across the window ---------- */
  const pointer = { x: 0, y: 0 };
  window.addEventListener(
    "pointermove",
    (e) => {
      if (e.pointerType === "touch") return;
      pointer.x = (e.clientX / window.innerWidth) * 2 - 1;
      pointer.y = (e.clientY / window.innerHeight) * 2 - 1;
    },
    { passive: true }
  );

  function createScene(canvas) {
    const scene = SCENES[canvas.dataset.scene];
    if (!scene) return;
    const gl = canvas.getContext("webgl", { alpha: true, antialias: true, powerPreference: "high-performance" });
    if (!gl) return;

    let uniforms;
    let attributes;
    let meshes;

    function setup() {
      const compile = (type, source) => {
        const shader = gl.createShader(type);
        gl.shaderSource(shader, source);
        gl.compileShader(shader);
        return shader;
      };
      const program = gl.createProgram();
      gl.attachShader(program, compile(gl.VERTEX_SHADER, VERT));
      gl.attachShader(program, compile(gl.FRAGMENT_SHADER, FRAG));
      gl.linkProgram(program);
      if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return false;
      gl.useProgram(program);

      uniforms = {};
      for (const name of ["uModel", "uView", "uEye", "uColorA", "uColorB", "uFlow"]) uniforms[name] = gl.getUniformLocation(program, name);
      attributes = ["aPos", "aNormal", "aT"].map((name) => gl.getAttribLocation(program, name));
      attributes.forEach((a) => gl.enableVertexAttribArray(a));

      meshes = {};
      for (const name of scene.shapes) {
        const { verts, index } = SHAPES[name]();
        const vertexBuffer = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, vertexBuffer);
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(verts), gl.STATIC_DRAW);
        const indexBuffer = gl.createBuffer();
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, indexBuffer);
        gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(index), gl.STATIC_DRAW);
        meshes[name] = { vertexBuffer, indexBuffer, count: index.length };
      }
      gl.enable(gl.DEPTH_TEST);
      gl.clearColor(0, 0, 0, 0);
      return true;
    }
    if (!setup()) return;

    let quality = 1;
    const look = { x: 0, y: 0 };

    function draw(t) {
      const dpr = Math.min(window.devicePixelRatio || 1, 2) * quality;
      const w = Math.max(1, Math.round(canvas.clientWidth * dpr));
      const h = Math.max(1, Math.round(canvas.clientHeight * dpr));
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
      gl.viewport(0, 0, w, h);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

      // Camera: the whole scene turns with the pointer and the scroll position
      const distance = 6;
      const f = 2.55;
      const near = 0.1;
      const far = 30;
      const aspect = w / h;
      const projection = new Float32Array([
        f / aspect, 0, 0, 0,
        0, f, 0, 0,
        0, 0, (far + near) / (near - far), -1,
        0, 0, (2 * far * near) / (near - far), 0,
      ]);
      gl.uniformMatrix4fv(uniforms.uView, false, multiply(projection, model([0, 0, -distance], [0, 0, 0], 1)));
      gl.uniform3f(uniforms.uEye, 0, 0, distance);

      const scroll = motionQuery.matches ? 0 : window.scrollY / window.innerHeight;
      const turn = model([0, 0, 0], [look.y * 0.3, look.x * 0.5 + scroll * 0.9, 0], 1);

      for (const part of scene.parts(t)) {
        const mesh = meshes[part.shape];
        gl.bindBuffer(gl.ARRAY_BUFFER, mesh.vertexBuffer);
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, mesh.indexBuffer);
        gl.vertexAttribPointer(attributes[0], 3, gl.FLOAT, false, 28, 0);
        gl.vertexAttribPointer(attributes[1], 3, gl.FLOAT, false, 28, 12);
        gl.vertexAttribPointer(attributes[2], 1, gl.FLOAT, false, 28, 24);
        gl.uniformMatrix4fv(uniforms.uModel, false, multiply(turn, part.m));
        gl.uniform3fv(uniforms.uColorA, part.a);
        gl.uniform3fv(uniforms.uColorB, part.b);
        gl.uniform1f(uniforms.uFlow, part.flow || 0);
        gl.drawElements(gl.TRIANGLES, mesh.count, gl.UNSIGNED_SHORT, 0);
      }
      canvas.parentElement.classList.add("is-webgl");
    }

    /* ---------- Render loop ---------- */
    const start = performance.now();
    let raf = 0;
    let running = false;
    let inView = true;
    let lost = false;
    let frames = 0;
    let sampleStart = 0;

    function frame(now) {
      raf = requestAnimationFrame(frame);
      look.x += (pointer.x - look.x) * 0.05;
      look.y += (pointer.y - look.y) * 0.05;
      draw((now - start) / 1000 + 2);

      // On slow machines, draw fewer pixels
      if (!sampleStart) sampleStart = now;
      if (++frames === 60) {
        if ((now - sampleStart) / frames > 24 && quality > 0.5) quality *= 0.8;
        frames = 0;
        sampleStart = now;
      }
    }

    function update() {
      const shouldRun = inView && !lost && !document.hidden && !motionQuery.matches;
      if (shouldRun && !running) {
        running = true;
        frames = sampleStart = 0;
        raf = requestAnimationFrame(frame);
      } else if (!shouldRun && running) {
        running = false;
        cancelAnimationFrame(raf);
      }
      if (motionQuery.matches && !lost) {
        look.x = look.y = 0;
        draw(2);
      }
    }

    if ("IntersectionObserver" in window) {
      new IntersectionObserver((entries) => {
        inView = entries[entries.length - 1].isIntersecting;
        update();
      }).observe(canvas);
    }
    document.addEventListener("visibilitychange", update);
    motionQuery.addEventListener("change", update);
    window.addEventListener("resize", update, { passive: true });
    canvas.addEventListener("webglcontextlost", (e) => {
      e.preventDefault();
      lost = true;
      canvas.parentElement.classList.remove("is-webgl");
      update();
    });
    canvas.addEventListener("webglcontextrestored", () => {
      lost = !setup();
      update();
    });
    update();
  }

  document.querySelectorAll("canvas[data-scene]").forEach(createScene);
})();
