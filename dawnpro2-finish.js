const dawnFinish = {
  size: 256,
  repeatsPerMillimetre: .86,
  normalStrength: .23,
  makeNormalPixels() {
    const {size} = this;
    // Repeat the same fine and medium grain across the entire tile.
    function hash(x, y) {
      let h = Math.imul(x + 109, 0x1bf5a9e9) ^ Math.imul(y + 71, 0x343afd);
      h = Math.imul(h ^ (h >>> 16), 0x45d9f3b);
      return ((h ^ (h >>> 16)) >>> 0) / 0xffffffff;
    }
    function octave(u, v, cells) {
      const x = u * cells, y = v * cells;
      const i = Math.floor(x), j = Math.floor(y);
      const a = x - i, b = y - j;
      const sx = a*a*(3 - 2*a), sy = b*b*(3 - 2*b);
      function sample(dx, dy) {
        return hash((i+dx+cells)%cells, (j+dy+cells)%cells);
      }
      const low = sample(0,0)*(1-sx) + sample(1,0)*sx;
      const high = sample(0,1)*(1-sx) + sample(1,1)*sx;
      return low*(1-sy) + high*sy;
    }
    function height(u, v) {
      return .55*octave(u,v,17) + .32*octave(u,v,37) + .13*octave(u,v,79);
    }
    const pixels = new Uint8Array(size * size * 4);
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const u = x / size, v = y / size, step = 1 / size;
      const dx = 4.6 * (height(u-step,v) - height(u+step,v));
      const dy = 4.6 * (height(u,v-step) - height(u,v+step));
      const length = Math.hypot(dx, dy, 1);
      const i = (y * size + x) * 4;
      pixels[i] = Math.round(127.5 * (1 + dx/length));
      pixels[i+1] = Math.round(127.5 * (1 + dy/length));
      pixels[i+2] = Math.round(127.5 * (1 + 1/length));
      pixels[i+3] = 255;
    }
    return pixels;
  },
};
if (typeof module !== 'undefined') module.exports = dawnFinish;
