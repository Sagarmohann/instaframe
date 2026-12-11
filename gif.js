// Small animated-GIF encoder for InstaFrame (no libraries).
// Each frame gets its own 256-colour palette (median cut on a 15-bit
// histogram), then LZW compression. Used by content.js.
var InstaFrameGif = (() => {
  // ---------- colour quantizer ----------
  function quantize(rgba) {
    const hist = new Uint32Array(32768);
    // True colour totals per bin, so pure black stays 0 and white stays 255
    // (the middle of a bin would turn them into 4 and 252).
    const rs = new Uint32Array(32768), gs = new Uint32Array(32768), bs = new Uint32Array(32768);
    const n = rgba.length >> 2;
    const keys = new Uint16Array(n);
    for (let i = 0, p = 0; i < n; i++, p += 4) {
      const k = ((rgba[p] >> 3) << 10) | ((rgba[p + 1] >> 3) << 5) | (rgba[p + 2] >> 3);
      keys[i] = k;
      hist[k]++;
      rs[k] += rgba[p];
      gs[k] += rgba[p + 1];
      bs[k] += rgba[p + 2];
    }
    const bins = [];
    for (let k = 0; k < 32768; k++) if (hist[k]) bins.push(k);

    const makeBox = (list) => {
      let rmin = 31, rmax = 0, gmin = 31, gmax = 0, bmin = 31, bmax = 0, count = 0;
      for (const k of list) {
        const r = k >> 10, g = (k >> 5) & 31, b = k & 31;
        if (r < rmin) rmin = r; if (r > rmax) rmax = r;
        if (g < gmin) gmin = g; if (g > gmax) gmax = g;
        if (b < bmin) bmin = b; if (b > bmax) bmax = b;
        count += hist[k];
      }
      const rr = rmax - rmin, gr = gmax - gmin, br = bmax - bmin;
      const axis = rr >= gr && rr >= br ? 0 : gr >= br ? 1 : 2;
      return { list, count, axis, range: Math.max(rr, gr, br) };
    };

    let boxes = [makeBox(bins)];
    while (boxes.length < 256) {
      let bi = -1, best = 0;
      for (let i = 0; i < boxes.length; i++) {
        const b = boxes[i];
        if (b.list.length < 2) continue;
        const score = b.range * Math.sqrt(b.count);
        if (score > best) { best = score; bi = i; }
      }
      if (bi < 0) break;
      const box = boxes[bi];
      const ch = box.axis === 0 ? (k) => k >> 10 : box.axis === 1 ? (k) => (k >> 5) & 31 : (k) => k & 31;
      const sorted = box.list.slice().sort((a, b) => ch(a) - ch(b));
      let acc = 0, cut = 1;
      const half = box.count / 2;
      for (let i = 0; i < sorted.length - 1; i++) {
        acc += hist[sorted[i]];
        if (acc >= half) { cut = i + 1; break; }
        cut = i + 1;
      }
      boxes.splice(bi, 1, makeBox(sorted.slice(0, cut)), makeBox(sorted.slice(cut)));
    }

    const palette = new Uint8Array(256 * 3);
    const lookup = new Uint8Array(32768);
    boxes.forEach((b, idx) => {
      let r = 0, g = 0, bl = 0, c = 0;
      for (const k of b.list) {
        r += rs[k];
        g += gs[k];
        bl += bs[k];
        c += hist[k];
        lookup[k] = idx;
      }
      palette[idx * 3] = Math.round(r / c);
      palette[idx * 3 + 1] = Math.round(g / c);
      palette[idx * 3 + 2] = Math.round(bl / c);
    });
    const indices = new Uint8Array(n);
    for (let i = 0; i < n; i++) indices[i] = lookup[keys[i]];
    return { palette, indices };
  }

  // ---------- byte buffer ----------
  class Buf {
    constructor(size = 1 << 20) { this.a = new Uint8Array(size); this.n = 0; }
    grow(extra) {
      if (this.n + extra <= this.a.length) return;
      let s = this.a.length * 2;
      while (s < this.n + extra) s *= 2;
      const b = new Uint8Array(s);
      b.set(this.a.subarray(0, this.n));
      this.a = b;
    }
    byte(v) { this.grow(1); this.a[this.n++] = v & 255; }
    word(v) { this.byte(v); this.byte(v >> 8); }
    str(s) { for (let i = 0; i < s.length; i++) this.byte(s.charCodeAt(i)); }
    bytes(arr) { this.grow(arr.length); this.a.set(arr, this.n); this.n += arr.length; }
    out() { return this.a.subarray(0, this.n); }
  }

  // ---------- LZW (same code-size rules as the classic GIF encoders) ----------
  const tab = new Int16Array(4096 * 256);
  const stamp = new Int32Array(4096 * 256);
  let gen = 1;
  function lzw(indices, out) {
    const mcs = 8, clear = 256, eoi = 257;
    const data = new Buf(indices.length + 1024);
    let cur = 0, bits = 0, size = mcs + 1, maxcode = (1 << size) - 1, next = eoi + 1;
    const emit = (code) => {
      cur |= code << bits;
      bits += size;
      while (bits >= 8) { data.byte(cur & 255); cur >>>= 8; bits -= 8; }
      if (next > maxcode && size < 12) {
        size++;
        maxcode = size === 12 ? 4096 : (1 << size) - 1;
      }
    };
    gen++;
    emit(clear);
    let prefix = indices[0];
    for (let i = 1; i < indices.length; i++) {
      const k = indices[i];
      const key = prefix * 256 + k;
      if (stamp[key] === gen) { prefix = tab[key]; continue; }
      emit(prefix);
      if (next < 4096) {
        tab[key] = next++;
        stamp[key] = gen;
      } else {
        emit(clear);
        gen++;
        size = mcs + 1;
        maxcode = (1 << size) - 1;
        next = eoi + 1;
      }
      prefix = k;
    }
    emit(prefix);
    emit(eoi);
    if (bits > 0) data.byte(cur & 255);

    out.byte(mcs);
    const d = data.out();
    for (let i = 0; i < d.length; i += 255) {
      const chunk = d.subarray(i, Math.min(i + 255, d.length));
      out.byte(chunk.length);
      out.bytes(chunk);
    }
    out.byte(0);
  }

  // ---------- encoder ----------
  function create(width, height) {
    const out = new Buf();
    out.str("GIF89a");
    out.word(width);
    out.word(height);
    out.byte(0x00); // no global colour table
    out.byte(0);
    out.byte(0);
    // loop forever
    out.byte(0x21); out.byte(0xff); out.byte(11); out.str("NETSCAPE2.0");
    out.byte(3); out.byte(1); out.word(0); out.byte(0);
    return {
      addFrame(rgba, delayCs) {
        const { palette, indices } = quantize(rgba);
        out.byte(0x21); out.byte(0xf9); out.byte(4);
        out.byte(0x04); // disposal: leave in place
        out.word(Math.max(2, Math.round(delayCs)));
        out.byte(0); out.byte(0);
        out.byte(0x2c);
        out.word(0); out.word(0); out.word(width); out.word(height);
        out.byte(0x80 | 7); // local colour table, 256 entries
        out.bytes(palette);
        lzw(indices, out);
      },
      finish() {
        out.byte(0x3b);
        return new Blob([out.out()], { type: "image/gif" });
      },
    };
  }

  return { create };
})();
