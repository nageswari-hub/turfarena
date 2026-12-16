(function (global) {
  const { TurfRegistry, TurfStore: S } = global;
  if (!TurfRegistry?.registerTab) {
    console.error('Booking QR Pass requires TurfRegistry.registerTab.');
    return;
  }

  // Offline fallback for ASCII JWTs. QR Model 2, version 10-L, byte mode, mask 0.
  function passMatrix(token) {
    if (token.length > 271) throw new Error('Pass is too large for the QR renderer.');
    const bytes = [0x40 | (token.length >> 12), (token.length >> 4) & 255];
    let carry = (token.length & 15) << 4;
    for (const char of token) {
      const value = char.charCodeAt(0);
      bytes.push(carry | (value >> 4));
      carry = (value & 15) << 4;
    }
    bytes.push(carry);
    for (let pad = 0; bytes.length < 274; pad++) bytes.push(pad % 2 ? 0x11 : 0xec);

    // Reed-Solomon parity over GF(256), 18 check bytes per block.
    function multiply(a, b) {
      let product = 0;
      while (b) {
        if (b & 1) product ^= a;
        a = (a << 1) ^ (a & 128 ? 0x11d : 0);
        b >>= 1;
      }
      return product;
    }
    const generator = [1];
    for (let i = 0, root = 1; i < 18; i++, root = multiply(root, 2)) {
      generator.push(0);
      for (let j = i + 1; j > 0; j--) generator[j] ^= multiply(generator[j - 1], root);
    }
    const blocks = [68, 68, 69, 69].map(length => {
      const data = bytes.splice(0, length);
      const work = data.concat(Array(18).fill(0));
      for (let i = 0; i < length; i++) {
        const factor = work[i];
        for (let j = 0; j < generator.length; j++) work[i + j] ^= multiply(factor, generator[j]);
      }
      return { data, parity: work.slice(length) };
    });
    const stream = [];
    for (const key of ['data', 'parity']) {
      for (let i = 0; i < blocks[3][key].length; i++) {
        for (const block of blocks) if (i < block[key].length) stream.push(block[key][i]);
      }
    }

    const size = 57;
    const matrix = Array.from({ length: size }, () => Array(size).fill(null));
    function pattern(cx, cy, radius) {
      for (let y = -radius; y <= radius; y++) {
        for (let x = -radius; x <= radius; x++) {
          if (!matrix[cy + y] || cx + x < 0 || cx + x >= size) continue;
          const d = Math.max(Math.abs(x), Math.abs(y));
          matrix[cy + y][cx + x] = radius === 4 ? d !== 2 && d !== 4 : d !== 1;
        }
      }
    }
    pattern(3, 3, 4);
    pattern(53, 3, 4);
    pattern(3, 53, 4);
    for (const x of [6, 28, 50]) {
      for (const y of [6, 28, 50]) if (matrix[y][x] === null) pattern(x, y, 2);
    }
    for (let i = 8; i < size - 8; i++) {
      matrix[i][6] ??= i % 2 === 0;
      matrix[6][i] ??= i % 2 === 0;
    }
    // Encoded version and format information for the fixed layout.
    for (let i = 0; i < 18; i++) {
      const x = 46 + i % 3, y = Math.floor(i / 3);
      matrix[y][x] = matrix[x][y] = Boolean(0x0a4d3 & (1 << i));
    }
    for (let i = 0; i < 15; i++) {
      const bit = Boolean(0x77c4 & (1 << i));
      matrix[i < 6 ? i : i < 8 ? i + 1 : size - 15 + i][8] = bit;
      matrix[8][i < 8 ? size - 1 - i : i === 8 ? 7 : 14 - i] = bit;
    }
    matrix[size - 8][8] = true;
    let bit = 0, up = true;
    for (let right = size - 1; right > 0; right -= 2) {
      if (right === 6) right--;
      for (let row = 0; row < size; row++) {
        const y = up ? size - 1 - row : row;
        for (let x = right; x >= right - 1; x--) {
          if (matrix[y][x] !== null) continue;
          const dark = Boolean(stream[bit >> 3] & (128 >> (bit % 8)));
          matrix[y][x] = dark !== ((x + y) % 2 === 0);
          bit++;
        }
      }
      up = !up;
    }
    return matrix;
  }

  function qrSvg(token) {
    const modules = global.QRCode?.create?.(token)?.modules;
    const matrix = modules ? Array.from({ length: modules.size }, (_, y) =>
      Array.from({ length: modules.size }, (_, x) => modules.get(y, x))) : passMatrix(token);
    const size = matrix.length + 8;
    let path = '';
    matrix.forEach((row, y) => row.forEach((dark, x) => {
      if (dark) path += `M${x + 4} ${y + 4}h1v1h-1z`;
    }));
    return `<svg role="img" aria-label="Booking check-in QR code" viewBox="0 0 ${size} ${size}"
      style="display:block;width:min(100%,325px);margin:16px auto" shape-rendering="crispEdges">
      <rect width="100%" height="100%" fill="white"/><path d="${path}" fill="black"/></svg>`;
  }

  async function request(path) {
    const response = await fetch('/api/m1/' + path, { headers: S.getAuthHeaders(), cache: 'no-store' });
    if (!response.headers.get('content-type')?.includes('application/json')) {
      throw new Error('Check-in service unavailable.');
    }
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || 'Unable to load pass.');
    return data;
  }

  function details(pass) {
    const esc = S.escapeHTML;
    return `<strong>${esc(pass.turf)}</strong>
      <p class="card-sub">${esc(pass.date)} · ${esc(pass.startTime)}–${esc(pass.endTime)} IST</p>
      <div class="text-sm muted" style="overflow-wrap:anywhere">Reference · ${esc(pass.bookingRef)}</div>`;
  }

  async function render(container, helpers) {
    const token = S.getState().auth?.token;
    container.innerHTML = '<section class="card"><h2 class="card-title">Booking QR Pass</h2><div role="status">Loading passes…</div></section>';
    const list = container.querySelector('[role="status"]');
    const current = () => list.isConnected && S.getState().auth?.token === token;
    if (!token) {
      list.textContent = 'Sign in to see your passes.';
      return;
    }
    try {
      const { bookings } = await request('passes');
      if (!current()) return;
      if (!bookings.length) {
        list.textContent = 'No upcoming, fully paid bookings.';
        return;
      }
      list.innerHTML = bookings.map((pass, index) => `
        <div class="card-header" style="margin-top:16px">
          <div>${details(pass)}</div>
          <button class="btn btn-primary btn-sm" data-pass="${index}">Show QR Pass</button>
        </div>`).join('');
      list.querySelectorAll('[data-pass]').forEach(button => {
        button.onclick = async () => {
          if (!current()) return;
          const booking = bookings[button.dataset.pass];
          let timer;
          helpers.openModal(`
            <div class="modal-header"><h3>Booking QR Pass</h3>
              <button class="btn btn-ghost btn-sm" id="closeModalBtn">Close</button></div>
            <div id="m1Pass" role="status">Generating your pass…</div>`, () => clearInterval(timer));
          const panel = document.getElementById('m1Pass');
          try {
            const pass = await request('bookings/' + encodeURIComponent(booking.bookingId) + '/pass');
            if (!panel.isConnected || !current()) return;
            panel.innerHTML = details(pass) + qrSvg(pass.token) +
              '<p class="card-sub">Show at the venue. Valid until the end of this slot.</p>';
            timer = setInterval(() => {
              if (!panel.isConnected || !current() || Date.now() >= Date.parse(pass.expiresAt)) {
                clearInterval(timer);
                panel.textContent = 'This pass is no longer valid.';
              }
            }, 1000);
          } catch (err) {
            if (panel.isConnected) panel.textContent = err.message;
          }
        };
      });
    } catch (err) {
      if (current()) list.textContent = err.message;
    }
  }

  TurfRegistry.registerTab({ id: 'm1-f16-pass', label: 'Booking QR Pass', render });
})(window);
