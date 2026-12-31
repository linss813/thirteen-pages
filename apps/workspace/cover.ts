// Layered woodblock landscape, drawn at the document's aspect ratio.
export function landscape() {
  let seed = 338;
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  function ridge(y: number, amp: number, fill: string, trees = false) {
    let d = "M0 270",
      forest = "";
    for (let i = 0; i <= 1100; i += 2) {
      const h =
        y +
        amp *
          (Math.sin(i / 105 + y) +
            Math.sin(i / 52 + 1) * 0.4 +
            Math.sin(i / 17) * 0.13) +
        rand() * 3;
      d += "L" + i + " " + h.toFixed(1);
      if (trees) {
        const z = (rand() * 13 + 5) * (1 + Math.abs(i - 600) / 800);
        forest +=
          '<path d="M' +
          i +
          " " +
          (h + 5) +
          "l" +
          -z * 0.23 +
          " 0 " +
          z * 0.23 +
          " -" +
          z +
          " " +
          z * 0.25 +
          " " +
          z +
          'Z"/>';
      }
    }
    return (
      '<g fill="' + fill + '"><path d="' + d + 'V270Z"/>' + forest + "</g>"
    );
  }
  let water = "",
    clouds = "",
    pines = "";
  for (let i = 0; i < 260; i++) {
    let x = rand() * 1100,
      y = 196 + rand() * 75;
    water +=
      '<rect x="' +
      x +
      '" y="' +
      y +
      '" width="' +
      (rand() * 70 + 2) +
      '" height="' +
      rand() * 2 +
      '" rx="1" fill="' +
      (i % 3 ? "#fff6db" : "#245690") +
      '" opacity="' +
      rand() * 0.7 +
      '"/>';
  }
  for (const [x, y, w] of [
    [95, 70, 310],
    [320, 113, 180],
    [880, 88, 190],
    [740, 130, 200],
    [1050, 40, 185],
    [15, 110, 290],
  ]) {
    for (let i = 0; i < 18; i++)
      clouds +=
        '<ellipse cx="' +
        (x + rand() * w - w / 2) +
        '" cy="' +
        (y - rand() * 9) +
        '" rx="' +
        rand() * 70 +
        '" ry="' +
        rand() * 5 +
        '" fill="#ffefd1" opacity=".68"/>';
  }
  for (let i = 0; i < 50; i++) {
    const x = i < 30 ? rand() * 194 : 1000 + rand() * 110,
      h = ((30 + rand() * 180) * Math.abs(535 - x)) / 535;
    pines +=
      '<g transform="translate(' +
      x +
      " 277) scale(" +
      h / 150 +
      ')" fill="' +
      (i % 3 ? "#102f50" : "#194467") +
      '"><path d="M-2 0V-150H2V0Z"/>';
    for (let j = 0; j < 19; j++) {
      const w = (j + 3) * (rand() + 0.8);
      pines +=
        '<path d="M0 ' +
        (-150 + j * 7) +
        "l" +
        -w +
        " " +
        (w * 0.77 + 7) +
        " " +
        w * 0.72 +
        " -4 -4 6 " +
        w +
        " -2 " +
        w * 0.48 +
        ' 1Z"/>';
    }
    pines += "</g>";
  }
  return `<svg viewBox="0 0 1100 270" preserveAspectRatio="xMidYMid slice" width="100%" height="100%" xmlns="http://www.w3.org/2000/svg">
 <defs>
 <linearGradient id="sky" x2="0" y2="1"><stop stop-color="#78b4e0"/><stop offset=".58" stop-color="#ffe7bf"/></linearGradient>
 <linearGradient id="lake" x2="0" y2="1"><stop stop-color="#c5e0e7"/><stop offset="1" stop-color="#4187b8"/></linearGradient>
 <linearGradient id="fuji" x2=".15" y2="1"><stop stop-color="#20487b"/><stop offset="1" stop-color="#709dcc"/></linearGradient>
 <filter id="grain"><feTurbulence baseFrequency=".48" numOctaves="3" stitchTiles="stitch"/></filter></defs>
 <path fill="url(#sky)" d="M0 0h1100v270H0z"/><circle cx="795" cy="76" r="45" fill="#fa794b"/>${clouds}
 ${ridge(153, 21, "#92abc4")}
 <path fill="url(#fuji)" d="M110 190Q364 144 477 42L492 41 503 45 521 43 539 46Q637 139 907 193Z"/>
 <path fill="#386292" d="M500 45L474 121 451 139 435 165 420 178 340 183 428 122Z M516 48L554 123 556 153 580 171 650 181 583 127Z"/>
 <path fill="#ebf3f8" d="M363 118Q419 93 477 42L492 41 503 45 521 43 539 46Q584 88 651 119L595 100 624 124 573 93 568 95 584 116 549 88 564 121 530 79 523 85 518 66 510 100 502 76 479 117 481 89 473 97 477 75 448 108 459 85 434 104 441 93 391 123 408 101Z"/>
 <path fill="#ffe2bd" d="M504 47L537 46 610 102 569 83 584 101 543 78 557 102 528 70 520 73 517 58Z"/>
 ${ridge(169, 14, "#587fa9")}${ridge(189, 10, "#376790", true)}
 <path fill="url(#lake)" d="M0 195H1100V270H0Z"/><path fill="#ffe1ae" opacity=".5" d="M775 195h44l-9 15 36 29-26 31H750l40-28-25-21Z"/>${water}
 <path fill="#214d73" d="M0 125Q155 140 240 196L403 218 0 232Z M1100 112L999 156 948 169 874 202 1100 217Z"/>
 <g transform="translate(881 133)" fill="#ae4028"><path d="M0 0H8L5 91H-4Z M59 0H67L72 91H63Z M-12 20H80V26H-12Z M-7 3H74V11H-7Z M31 8H36V24H31Z"/><path d="M-20 -6Q34 2 88 -6L84 1Q30 10 -16 1Z" fill="#142f48"/><path d="M-9 88H10V93H-9Z M58 88H77V93H58Z" fill="#172e49"/></g>
 <path fill="#15395a" d="M0 180L192 239 268 249 361 270H0ZM1100 190L1018 222 945 242 909 247 841 270H1100Z"/>${pines}
 <g stroke="#294565" fill="none" stroke-width="2"><path d="M270 61q8 -2 13 4 4 -9 14 -10M309 48q6 0 9 4 3 -6 10 -7M302 76q5 -1 9 3 3 -5 9 -6"/></g>
 <path d="M0 0H1100V270H0Z" filter="url(#grain)" opacity=".19" style="mix-blend-mode:multiply"/></svg>`;
}
