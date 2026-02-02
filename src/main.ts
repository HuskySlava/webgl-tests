// ============================================================================
// WebGL Square Factory — draw many colored squares in one draw call
// ============================================================================
// This builds on the single-square demo. The big changes:
//   1. Each vertex now carries its own color (not hardcoded in the shader).
//   2. We have an `addSquare()` function that pushes vertices into a list.
//   3. ALL squares get uploaded to the GPU at once and drawn in a single
//      `drawArrays` call. One call per square would be slow — batching is
//      the standard approach.

// ============================================================================
// STEP 1: Get a WebGL rendering context
// ============================================================================
const canvas = document.getElementById('gl') as HTMLCanvasElement;
const gl = canvas.getContext('webgl')!;

// ============================================================================
// STEP 2: Shaders — now with per-vertex color
// ============================================================================
// Previously the fragment shader had a hardcoded color. Now each vertex
// carries an RGB color alongside its position, and the shaders pass that
// color through so every square can be a different color.
//
// New concepts:
//   `attribute vec3 aColor` — a second input that the vertex shader receives
//       for each vertex, just like aPosition. This time it's 3 floats (r,g,b).
//
//   `varying vec3 vColor` — a "varying" is how the vertex shader sends data
//       to the fragment shader. The vertex shader writes to it; the fragment
//       shader reads from it. The GPU automatically interpolates the value
//       across the triangle's surface (so if two corners had different colors,
//       the pixels in between would blend). In our case every corner of a
//       square has the same color, so there's no visible blending.

const vsSource = `
  attribute vec2 aPosition;
  attribute vec3 aColor;
  varying vec3 vColor;
  void main() {
    vColor = aColor;
    gl_Position = vec4(aPosition, 0.0, 1.0);
  }
`;

const fsSource = `
  precision mediump float;
  varying vec3 vColor;
  void main() {
    gl_FragColor = vec4(vColor, 1.0);
  }
`;

// ============================================================================
// STEP 3: Compile shaders & link program (same as before)
// ============================================================================
function createShader(type: number, source: string): WebGLShader {
  const shader = gl.createShader(type)!;
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  return shader;
}

const vs = createShader(gl.VERTEX_SHADER, vsSource);
const fs = createShader(gl.FRAGMENT_SHADER, fsSource);

const program = gl.createProgram()!;
gl.attachShader(program, vs);
gl.attachShader(program, fs);
gl.linkProgram(program);
gl.useProgram(program);

// ============================================================================
// STEP 4: The square factory — addSquare()
// ============================================================================
// Instead of hand-writing vertex arrays, we collect vertices in a plain JS
// array and convert to Float32Array once at the end. Each vertex has 5 floats:
//   [x, y, r, g, b]
//
// `addSquare(x, y, size, r, g, b)` takes a center position (in clip space,
// -1 to +1), a size (also in clip space units), and an RGB color (0–1 each).
// It pushes 6 vertices (2 triangles) — same layout as the single-square demo.

const vertexData: number[] = [];

function addSquare(
  x: number, y: number, size: number,
  r: number, g: number, b: number,
) {
  const half = size / 2;

  // Four corners of the square
  const left   = x - half;
  const right  = x + half;
  const bottom = y - half;
  const top    = y + half;

  // Triangle 1: bottom-left → bottom-right → top-right
  // Triangle 2: bottom-left → top-right    → top-left
  // Each vertex: x, y, r, g, b
  // prettier-ignore
  vertexData.push(
    left,  bottom,  r, g, b,
    right, bottom,  r, g, b,
    right, top,     r, g, b,

    left,  bottom,  r, g, b,
    right, top,     r, g, b,
    left,  top,     r, g, b,
  );
}

// ============================================================================
// STEP 5: Create a bunch of squares
// ============================================================================
// Let's show off the factory with several squares of different positions,
// sizes, and colors. Coordinates are in clip space (-1 to +1).

addSquare(-0.5,  0.5,  0.4,  1.0, 0.2, 0.2);  // top-left,     red
addSquare( 0.5,  0.5,  0.4,  0.2, 1.0, 0.2);  // top-right,    green
addSquare(-0.5, -0.5,  0.4,  0.2, 0.2, 1.0);  // bottom-left,  blue
addSquare( 0.5, -0.5,  0.4,  1.0, 1.0, 0.2);  // bottom-right, yellow
addSquare( 0.0,  0.0,  0.3,  1.0, 0.5, 0.0);  // center,       orange (smaller)

// ============================================================================
// STEP 6: Upload all vertex data to the GPU in one go
// ============================================================================
// We convert the plain JS array to a Float32Array (the raw binary format the
// GPU expects) and upload it into a single buffer. One upload, one draw call
// — that's the efficient way to do it.

const vertices = new Float32Array(vertexData);
const buffer = gl.createBuffer();
gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
gl.bufferData(gl.ARRAY_BUFFER, vertices, gl.STATIC_DRAW);

// ============================================================================
// STEP 7: Configure attribute pointers — stride and offset
// ============================================================================
// This is the trickiest part that changed. Before, each vertex was just 2
// floats (x, y) with no gaps. Now each vertex is 5 floats (x, y, r, g, b)
// packed together in one buffer. We need to tell the GPU how to pull apart
// each attribute from this interleaved data.
//
// The key concepts are STRIDE and OFFSET:
//
//   STRIDE = how many bytes to jump from one vertex to the next.
//            Each vertex has 5 floats × 4 bytes per float = 20 bytes.
//            So after reading one vertex's data, skip ahead 20 bytes
//            to find the next vertex.
//
//   OFFSET = where (in bytes) does THIS attribute start within a vertex.
//            Position (x, y) starts at byte 0.
//            Color (r, g, b) starts at byte 8 (after the 2 position floats
//            × 4 bytes each).
//
// Visually, the buffer looks like this:
//   [x, y, r, g, b,  x, y, r, g, b,  x, y, r, g, b, ...]
//    |        |        |        |
//    └ aPosition       └ aPosition
//           |                  |
//           └ aColor           └ aColor
//
//   stride = 20 bytes (5 floats × 4 bytes)
//   position offset = 0 bytes
//   color offset = 8 bytes (2 floats × 4 bytes)

const FLOATS_PER_VERTEX = 5;
const STRIDE = FLOATS_PER_VERTEX * Float32Array.BYTES_PER_ELEMENT; // 20 bytes

// Position attribute: 2 floats starting at byte 0
const aPosition = gl.getAttribLocation(program, 'aPosition');
gl.enableVertexAttribArray(aPosition);
gl.vertexAttribPointer(aPosition, 2, gl.FLOAT, false, STRIDE, 0);

// Color attribute: 3 floats starting at byte 8
const aColor = gl.getAttribLocation(program, 'aColor');
gl.enableVertexAttribArray(aColor);
gl.vertexAttribPointer(aColor, 3, gl.FLOAT, false, STRIDE, 2 * Float32Array.BYTES_PER_ELEMENT);

// ============================================================================
// STEP 8: Clear and draw everything in one call
// ============================================================================
// `vertexData.length / FLOATS_PER_VERTEX` gives us the total number of
// vertices across ALL squares. Each square contributes 6 vertices, so with
// 5 squares that's 30 vertices = 10 triangles = 5 squares on screen.

const vertexCount = vertexData.length / FLOATS_PER_VERTEX;

gl.clearColor(0.0, 0.0, 0.0, 1.0);
gl.clear(gl.COLOR_BUFFER_BIT);
gl.drawArrays(gl.TRIANGLES, 0, vertexCount);
