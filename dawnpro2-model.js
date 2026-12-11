/* All dimensions are in millimetres. Z runs from USB to the headphone end. */
function buildDawnPro2() {
  const width = 23.2, thickness = 11.4, length = 42.5;
  const bx = width / 2, by = thickness / 2, end = length / 2, radius = 2.35;
  const span = bx - radius, side = by - radius;
  const tau = 2 * Math.PI;
  const materials = {
    aluminium: { color: [.77, .78, .80], metal: .96, rough: .46, grain: 1 },
    cap: { color: [.78, .79, .81], metal: .96, rough: .41, grain: .78 },
    cut: { color: [.55, .57, .59], metal: .89, rough: .30, grain: .20 },
    seam: { color: [.24, .26, .28], metal: .54, rough: .49, grain: 0 },
    dark: { color: [.079, .092, .107], metal: .22, rough: .46, grain: 0 },
    interior: { color: [.018, .021, .025], metal: .05, rough: .79, grain: 0 },
    steel: { color: [.62, .66, .70], metal: .94, rough: .22, grain: 0 },
    gold: { color: [.78, .53, .23], metal: .91, rough: .24, grain: 0 },
    button: { color: [.72, .74, .75], metal: .88, rough: .31, grain: .45 },
    usb: { color: [.12, .14, .16], metal: .16, rough: .59, grain: 0 },
  };
  const groups = Object.fromEntries(Object.keys(materials).map(key => [key, []]));
  const subtract = (a, b) => a.map((value, i) => value - b[i]);
  const cross = (a, b) => [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
  const dot = (a, b) => a.reduce((sum, value, i) => sum + value * b[i], 0);
  function triangle(a, b, c, material, facing, smooth) {
    const normal = cross(subtract(b, a), subtract(c, a));
    const magnitude = Math.hypot(...normal);
    if (magnitude < 1e-8) return;
    const flip = dot(normal, facing) < 0;
    const sign = flip ? -1 : 1;
    const flat = normal.map(value => sign * value / magnitude);
    const points = [a, b, c];
    for (const i of (flip ? [0, 2, 1] : [0, 1, 2])) {
      groups[material].push(...points[i], ...(smooth ? smooth[i] : flat));
    }
  }
  function quad(a, b, c, d, material, facing, smooth) {
    triangle(a, b, c, material, facing, smooth && [smooth[0], smooth[1], smooth[2]]);
    triangle(a, c, d, material, facing, smooth && [smooth[0], smooth[2], smooth[3]]);
  }

  function plane(map, normal) {
    function rectangle(u0, u1, v0, v1, material) {
      if (u1 - u0 < 1e-6 || v1 - v0 < 1e-6) return;
      quad(map(u0, v0, 0), map(u1, v0, 0), map(u1, v1, 0), map(u0, v1, 0), material, normal);
    }
    function opening(hole, u0, u1, v0, v1, material) {
      const { u, v, rings, axis = 0 } = hole;
      const directions = Array.from({length: 64}, (_, i) => i * tau / 64);
      for (const x of [u0, u1]) for (const y of [v0, v1]) {
        directions.push((Math.atan2(y - v, x - u) + tau) % tau);
      }
      directions.sort((a, b) => a - b);
      const vectors = directions.map(angle => [Math.cos(angle), Math.sin(angle)]);
      const border = vectors.map(([x, y]) => {
        const t = Math.min(
          Math.abs(x) < 1e-8 ? Infinity : ((x > 0 ? u1 : u0) - u) / x,
          Math.abs(y) < 1e-8 ? Infinity : ((y > 0 ? v1 : v0) - v) / y,
        );
        return map(u + t * x, v + t * y, 0);
      });
      let old = border;
      for (const [r, half, z, surface] of rings) {
        const next = vectors.map(([x, y]) => {
          let t = r;
          if (half > 0) {
            const major = Math.abs(axis ? y : x), minor = Math.abs(axis ? x : y);
            const straight = minor > 1e-8 ? r / minor : Infinity;
            t = straight * major <= half
              ? straight
              : half * major + Math.sqrt(Math.max(0, r * r - half * half * minor * minor));
          }
          return map(u + x * t, v + y * t, z);
        });
        for (let i = 0; i < vectors.length; i++) {
          const j = (i + 1) % vectors.length;
          const inward = subtract(map(u, v, z), next[i]);
          const facing = old === border ? normal : normal.map((n, k) => n + inward[k]);
          quad(old[i], old[j], next[j], next[i], surface || material, facing);
        }
        old = next;
      }
      const center = map(u, v, rings.at(-1)[2]);
      for (let i = 0; i < old.length; i++) {
        triangle(old[i], old[(i + 1) % old.length], center, 'interior', normal);
      }
    }
    function panel(u0, u1, v0, v1, rows, material) {
      let low = v0;
      rows.forEach((row, i) => {
        const high = rows[i + 1] ? (row[0].v + rows[i + 1][0].v) / 2 : v1;
        let left = u0;
        row.forEach((hole, j) => {
          const right = row[j + 1] ? (hole.u + row[j + 1].u) / 2 : u1;
          opening(hole, left, right, low, high, material);
          left = right;
        });
        low = high;
      });
      if (!rows.length) rectangle(u0, u1, v0, v1, material);
    }
    return { rectangle, panel };
  }

  const ventRings = [[.58, 0, 0], [.49, 0, -.12, 'cut'], [.45, 0, -.85, 'dark'], [.44, 0, -.98, 'interior']];
  const vents = Array.from({length: 4}, (_, row) =>
    Array.from({length: 5}, (_, col) => ({
      u: (col - 2) * 2.23, v: -7.66 + row * 2.16, rings: ventRings,
    })),
  );
  const keys = [
    { u: 0, v: -9.1, half: 3.56 },
    { u: 0, v: 1.2, half: 1.75 },
  ];
  function keySlot(key) {
    return { ...key, axis: 1, rings: [
      [1.19, key.half, 0], [1.10, key.half, -.13, 'cut'],
      [1.05, key.half, -.8, 'dark'],
    ] };
  }
  const front = plane((u, v, d) => [u, by + d, v], [0, 1, 0]);
  const back = plane((u, v, d) => [u, -by - d, v], [0, -1, 0]);
  const right = plane((u, v, d) => [bx + d, u, v], [1, 0, 0]);
  const left = plane((u, v, d) => [-bx - d, u, v], [-1, 0, 0]);
  const bodyEnd = end - 1.72;
  front.rectangle(-span, span, -bodyEnd, -9.06, 'aluminium');
  front.panel(-span, span, -9.06, .30, vents, 'aluminium');
  front.rectangle(-span, span, .30, bodyEnd, 'aluminium');
  back.rectangle(-span, span, -bodyEnd, bodyEnd, 'aluminium');
  right.panel(-side, side, -bodyEnd, bodyEnd, keys.map(key => [keySlot(key)]), 'aluminium');
  left.rectangle(-side, side, -bodyEnd, bodyEnd, 'aluminium');

  function perimeter(inset, z) {
    const corners = [[span, side], [-span, side], [-span, -side], [span, -side]];
    return corners.flatMap(([x, y], corner) => Array.from({length: 13}, (_, i) => {
      const angle = corner * Math.PI / 2 + i * Math.PI / 24;
      const n = [Math.cos(angle), Math.sin(angle), 0];
      return { p: [x + (radius - inset) * n[0], y + (radius - inset) * n[1], z], n };
    }));
  }
  function perimeterStrip(a, b, material, cornersOnly = false, normalZ = [0, 0]) {
    a.forEach(({ p, n }, i) => {
      if (cornersOnly && i % 13 === 12) return;
      const j = (i + 1) % a.length;
      function tilted(n, z) {
        return [n[0] * Math.sqrt(1 - z*z), n[1] * Math.sqrt(1 - z*z), z];
      }
      const ns = [tilted(n, normalZ[0]), tilted(a[j].n, normalZ[0]),
        tilted(b[j].n, normalZ[1]), tilted(b[i].n, normalZ[1])];
      quad(p, a[j].p, b[j].p, b[i].p, material, ns[0], ns);
    });
  }
  perimeterStrip(perimeter(0, -bodyEnd), perimeter(0, bodyEnd), 'aluminium', true);
  const headphones = [[
    { u: -4.60, v: 0, rings: [
      [3.13, 0, 0], [3.01, 0, -.12, 'cut'], [2.86, 0, -.13, 'dark'],
      [2.72, 0, -.16, 'gold'], [2.45, 0, -.28, 'gold'], [2.20, 0, -.62, 'gold'],
      [2.20, 0, -1.42, 'gold'], [2.18, 0, -4.55, 'interior'],
    ] },
    { u: 5.05, v: 0, rings: [
      [2.55, 0, 0], [2.43, 0, -.13, 'cut'], [2.23, 0, -.15, 'steel'],
      [1.90, 0, -.33, 'dark'], [1.77, 0, -.58, 'dark'],
      [1.77, 0, -3.2, 'interior'], [1.62, 0, -3.43, 'steel'],
      [1.43, 0, -4.5, 'interior'],
    ] },
  ]];
  const usb = [[{ u: 0, v: 0, rings: [
    [1.62, 2.93, 0], [1.48, 2.93, -.18, 'cut'], [1.31, 2.86, -.40, 'steel'],
    [1.27, 2.86, -2.38, 'dark'], [1.27, 2.83, -4.16, 'interior'],
  ] }]];
  for (const sign of [-1, 1]) {
    const bands = [
      [0, bodyEnd, 0], [.09, bodyEnd + .06, .32], [.18, bodyEnd + .065, .45],
      [.18, bodyEnd + .15, .1], [0, bodyEnd + .21, 0], [0, end - .37, 0],
      [.027, end - .228, .38], [.108, end - .108, .71], [.228, end - .027, .93],
      [.37, end, 1],
    ];
    for (let i = 0; i < bands.length - 1; i++) {
      const [a, z, nz] = bands[i], [b, nextZ, nextNz] = bands[i + 1];
      const material = i === 2 || i === 3 ? 'seam' : 'cap';
      perimeterStrip(perimeter(a, z * sign), perimeter(b, nextZ * sign),
        material, false, [nz * sign, nextNz * sign]);
    }
    const normal = [0, 0, sign];
    const map = (u, v, d) => [u, v, sign * (end + d)];
    const face = plane(map, normal);
    face.panel(-span, span, -side, side, sign > 0 ? headphones : usb, 'cap');
    face.rectangle(-span, span, side, by - .37, 'cap');
    face.rectangle(-span, span, -by + .37, -side, 'cap');
    face.rectangle(span, bx - .37, -side, side, 'cap');
    face.rectangle(-bx + .37, -span, -side, side, 'cap');
    const edge = perimeter(.37, sign * end);
    const centers = [[span, side], [-span, side], [-span, -side], [span, -side]];
    edge.forEach(({p}, i) => {
      if (i % 13 === 12) return;
      const [x, y] = centers[Math.floor(i / 13)];
      triangle(p, edge[i + 1].p, map(x, y, 0), 'cap', normal);
    });
  }

  function capsule(u, v, half, vertical, layers, map, normal, material) {
    const contours = layers.map(([r, depth]) =>
      Array.from({length: 34}, (_, i) => {
        const a = i % 17 * Math.PI / 16 + (i >= 17 ? Math.PI : 0);
        const along = (i >= 17 ? -1 : 1) * half + r * Math.sin(a);
        return vertical ? map(u + r * Math.cos(a), v + along, depth)
          : map(u + along, v + r * Math.cos(a), depth);
      }),
    );
    const center = map(u, v, layers.at(-1)[1]);
    contours.forEach((ring, k) => ring.forEach((point, i) => {
      const j = (i + 1) % ring.length;
      if (k === contours.length - 1) triangle(point, ring[j], center, material, normal);
      else {
        const outside = subtract(point, map(u, v, layers[k][1]));
        const faceNormal = normal.map((n, index) => n * .2 + outside[index]);
        quad(point, ring[j], contours[k + 1][j], contours[k + 1][i], material, faceNormal);
      }
    }));
  }
  for (const key of keys) {
    capsule(key.u, key.v, key.half - .1, true,
      [[.91, -.46], [.93, .25], [.88, .42], [.74, .52]],
      (u, v, d) => [bx + d, u, v], [1, 0, 0], 'button');
  }
  capsule(0, 0, 2.64, false, [[.38, -4.1], [.38, -1.4], [.29, -1.29]],
    (u, v, d) => [u, v, -end - d], [0, 0, -1], 'usb');
  for (const sign of [-1, 1]) for (let i = 0; i < 12; i++) {
    const x = (i - 5.5) * .42, y = .384 * sign;
    quad([x - .07, y, -end + 1.67], [x + .07, y, -end + 1.67],
      [x + .07, y, -end + 3.11], [x - .07, y, -end + 3.11], 'gold', [0, sign, 0]);
  }
  return { groups, materials };
}
function makeDawnEngraving() {
  const lettering = document.createElement('canvas');
  lettering.width = 2048;
  lettering.height = 512;
  const ink = lettering.getContext('2d');
  // Trace the shapes in the straightened reference photo.
  ink.scale(lettering.width / 1500, lettering.height / 279);
  ink.translate(-105, -445);
  ink.fillStyle = '#fff';
  ink.strokeStyle = '#fff';
  ink.lineCap = 'round';
  ink.lineJoin = 'round';
  function stroke(path, width) {
    ink.lineWidth = width;
    ink.stroke(new Path2D(path));
  }
  stroke('M146 682 C188 624 231 557 283 512 C269 526 249 565 243 597 C234 638 243 636 265 601 C307 548 357 499 378 495 C416 484 380 552 348 601 C326 638 298 668 277 683', 5.5);
  stroke('M345 644 C357 636 371 627 365 625 C355 623 344 634 343 643 C350 652 373 641 383 632 C374 638 370 647 378 647 C388 647 401 632 397 627 C392 622 385 634 391 641 C400 641 414 629 417 627 C411 633 405 647 414 646 C424 642 435 628 436 625 C434 635 421 646 428 647 C436 647 447 629 451 627 C455 632 442 642 451 645 C458 646 469 635 476 630 C472 635 461 648 473 647 C489 642 508 619 528 586 C514 597 496 622 492 639 C489 652 507 643 514 632 C519 626 522 630 519 638 C526 635 537 624 543 624 C537 633 534 642 541 644 C551 645 572 630 575 624 C570 628 560 643 569 646 C579 651 603 630 608 613 M562 679 C586 653 605 619 621 615 C633 613 635 626 622 638 C615 645 601 650 594 641', 4.6);
  stroke('M678 508 V675', 3.5);
  stroke('M710 596 V518 H758 L778 527 L791 540 V571 L777 588 L758 596 Z', 5.1);
  stroke('M814 596 V547 L820 533 L839 518 H875 V596 M814 556 H858', 5.1);
  stroke('M901 519 V566 Q902 596 925 596 H950 Q977 596 977 567 V519 M938 519 V576', 5.1);
  stroke('M1003 596 V518 H1035 Q1062 518 1062 546 V596', 5.1);
  stroke('M1127 596 V518 H1175 L1191 526 L1204 539 L1193 550 L1177 557 H1127', 5.1);
  stroke('M1224 596 V518 H1274 Q1298 517 1305 537 Q1308 550 1281 556 H1224 M1271 556 Q1306 563 1306 589 V596', 5.1);
  stroke('M1345 518 H1384 L1405 539 V574 L1383 596 H1344 L1324 575 V540 Z', 5.1);
  stroke('M1450 517 H1561 V592 H1450 V666 H1560', 5.4);

  ink.textBaseline = 'alphabetic';
  ink.font = '500 28px Bahnschrift, "Segoe UI", sans-serif';
  function legend(text, y) {
    const width = ink.measureText(text).width;
    ink.save();
    ink.translate(707, y);
    ink.scale(700 / width, 1);
    ink.fillText(text, 0, 0);
    ink.restore();
  }
  legend('DUAL CS43198 DAC  32BIT/384KHZ & DSD256', 635);
  legend('2ND-GENERATION ONLINE INTERACTIVE DSP', 670);
  return lettering;
}
if (typeof module !== 'undefined') module.exports = { buildDawnPro2 };
