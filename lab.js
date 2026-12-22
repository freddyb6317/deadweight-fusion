(()=>{
"use strict";
// src/lab/model.js
  var pins = ["E+", "E\u2212", "S+", "S\u2212", "SH"];
  var faults = {
    feed: ["Low excitation supply", "Check the feed under load, then compare with the independent bench supply."],
    lug: ["Loose or resistive excitation joint", "Compare excitation at both ends. A sound cell and cable leave the field joint."],
    open: ["Broken cable conductor", "Isolate the cord and compare each pin with its matching pin at the other end."],
    flex: ["Intermittent cable", "Compare the same conductor relaxed and flexed."],
    reverse: ["Crossed signal pair", "Trace S+ and S\u2212 end to end. The direct cell response has the correct polarity."],
    wet: ["Cable leakage to shield", "Isolate the cable and compare each wire with shield. The cell passes on its own."],
    shunt: ["Signal pair short in cable", "Check cable S+ to S\u2212 with both ends disconnected."],
    bridge: ["Open bridge arm", "Check the isolated bridge input and output against the card."],
    partial: ["Shunted bridge arm", "One bridge arm is bypassed in part. Check bridge resistance and zero."],
    zero: ["Cell zero shift", "Measure unloaded output on the bench and divide by the measured excitation."],
    weak: ["Cell sensitivity loss", "Subtract unloaded from loaded output. Normalize the change by actual excitation and load fraction."],
    leak: ["Cell leakage to body", "Check the isolated bridge leads against the bonded body."],
    good: ["Within spec", "The field response, isolated bridge and cable agree with the fixture card."]
  };
  var internal = ["bridge", "partial", "zero", "weak", "leak"];
  function ticket(seed, force) {
    let x = seed >>> 0;
    function rand() {
      x = Math.imul(1664525, x) + 1013904223 >>> 0;
      return x / 4294967296;
    }
    const pick = (a) => a[Math.floor(rand() * a.length)];
    const kind = pick(Object.keys(faults)), cap = pick([1e3, 2500, 5e3, 1e4]), rated = pick([2, 3]), rin = pick([350, 385, 400]);
    const t = {
      seed,
      kind: force || kind,
      cap,
      rated,
      rin,
      pin: Math.floor(rand() * 4),
      arm: Math.floor(rand() * 4),
      r: 350 + rand() * 0.7 - 0.35,
      source: pick([5, 10]),
      z: (rand() - 0.5) * 9e-3,
      gain: 0.998 + 4e-3 * rand(),
      wire: 0.12 + 0.55 * rand(),
      severity: 0.2 + 0.55 * rand(),
      sign: rand() < 0.5 ? -1 : 1
    };
    if (t.kind === "lug") t.pin %= 2;
    return t;
  }
  function solve(edges, a, b, voltage) {
    const linked = new Set(voltage == null ? [b] : [a, b]);
    for (let i = 0; i < 12; i++) for (const [u, v] of edges) {
      if (linked.has(u)) linked.add(v);
      if (linked.has(v)) linked.add(u);
    }
    if (!linked.has(a)) return null;
    const nodes = [...linked].filter((i) => i !== b && (voltage == null || i !== a));
    const V = Array(12).fill(null);
    V[b] = 0;
    if (voltage != null) V[a] = voltage;
    const n = nodes.length;
    const m = nodes.map((i) => {
      const row = Array(n + 1).fill(0);
      if (voltage == null && i === a) row[n] = 1;
      for (const [u, v, r] of edges) {
        if (i !== u && i !== v) continue;
        const j = u === i ? v : u, k = nodes.indexOf(j);
        row[nodes.indexOf(i)] += 1 / r;
        if (k >= 0) row[k] -= 1 / r;
        else row[n] += V[j] / r;
      }
      return row;
    });
    for (let i = 0; i < n; i++) {
      const d = m[i][i];
      for (let j = i; j <= n; j++) m[i][j] /= d;
      for (let k = 0; k < n; k++) if (k !== i) {
        const f = m[k][i];
        for (let j = i; j <= n; j++) m[k][j] -= f * m[i][j];
      }
    }
    nodes.forEach((id, i) => V[id] = m[i][n]);
    return V;
  }
  function network(t, s) {
    const k = t.kind, edges = [], add = (a, b, r) => edges.push([a, b, r]);
    if (s.rig !== "cell") {
      for (let i = 0; i < 5; i++) {
        if (t.pin === i && (k === "open" || s.flex && k === "flex")) continue;
        if (s.rig === "field" && (s.lift & (1 << i))) continue; const j = k === "reverse" && [2, 3].includes(i) ? 5 - i : i;
        const joint=k==="lug" && s.rig==="field" && i===t.pin;
        if(joint && t.lugVolts===0)continue;
        const loss=joint?(t.lugVolts>0?Math.max(0,t.rin*(t.source/t.lugVolts-1)-2*t.wire):60*t.severity):0;
        add(i,5+j,t.wire+loss);
      }
      if (k === "wet") add(5 + t.pin, 9, t.severity * 8e6);
      if (k === "shunt") add(7, 8, t.severity * 90);
    }
    if (s.rig !== "cord") {
      const trim = Math.max(1e-4, (t.rin - 350) / 2);
      add(5, 10, trim);
      add(6, 11, trim);
      const z = t.z + (k === "zero" ? t.sign * 0.32 * t.severity : 0);
      const gain = t.gain * (k === "weak" ? 1 - t.severity : 1);
      const d = (z + t.rated * gain * s.load) * t.rin / 350 / 1e3;
      [[10, 7, -1], [7, 11, 1], [10, 8, 1], [8, 11, -1]].forEach(([a, b, sign2], i) => {
        if (k === "bridge" && i === t.arm) return;
        add(a, b, t.r * (1 + sign2 * d) * (k === "partial" && i === t.arm ? 1 - 0.16 * t.severity : 1));
      });
      if (k === "leak") add(5 + t.pin, 9, t.severity * 8e6);
    }
    return edges;
  }
  function energized(t,s){
    const edges=network(t,s), src=s.rig==="cell"?5:0;
    const supply=t.source*(s.rig==="field"&&t.kind==="feed"?t.severity:1);
    const free=solve(edges,src,src+1,supply);
    const {red:a,black:b}=s;
    if(a===b || free[a]==null || free[b]==null || s.mode.includes("Ω")) return free;
    edges.push([a,b,1e7]);
    return solve(edges,src,src+1,supply);
  }
  function read(t, s) {
    const { red: a, black: b, rig, mode, power } = s;
    if (a == null || b == null) return "\u2014";
    const ohm = mode === "\u03A9" || mode === "M\u03A9";
    if (ohm && power) return "LIVE";
    if (ohm && rig === "field") return "ISOLATE";
    if (a === b) return 0;
    const edges = network(t, s);
    if (ohm) {
      const R = solve(edges, a, b, null)?.[a];
      return R == null || R > 4e7 || mode === "\u03A9" && R > 9999 ? "OL" : R / (mode === "M\u03A9" ? 1e6 : 1);
    }
    if (!power) return 0;
    const loaded=energized(t,s);
    if(loaded[a]==null||loaded[b]==null)return "OPEN";
    const val = (loaded[a] - loaded[b]) * (mode === "mV" ? 1e3 : 1);
    return mode === "mV" && Math.abs(val) > 600 ? "RANGE" : val;
  }
  var wires = [0, 1, 2, 3];
  var paths = (i) => pins[i] + " A\u2013B";
  function measured(records, rig, mode, a, b, load2, flex) {
    return records.find((r) => r.rig === rig && r.mode === mode && r.power === !mode.includes("\u03A9") && (load2 == null || r.load === load2) && (flex == null || r.flex === flex) && (r.red === a && r.black === b || r.red === b && r.black === a));
  }
  function plan(kind, records, pin = null) {
    const list = [];
    const has = (...args) => !!measured(records, ...args);
    const add = (label, ok) => list.push({ label, ok });
    const check = (label, ...args) => add(label, has(...args));
    const possible = (label, test, ids = wires) => add(label, ids.some((i) => (pin == null || pin === i) && test(i)));
    const span2 = () => {
      check("Cell \xB7 B excitation \xB7 V", "cell", "V", 5, 6);
      check("Cell \xB7 B signal \xB7 empty \xB7 mV", "cell", "mV", 7, 8, 0);
      check("Cell \xB7 B signal \xB7 half load \xB7 mV", "cell", "mV", 7, 8, 0.5);
    };
    const continuity = (i, flex) => has("cord", "\u03A9", i, i + 5, null, flex);
    const body = () => check("Cell \xB7 B E+ to body SH \xB7 M\u03A9", "cell", "M\u03A9", 5, 9);
    const insulation = (i) => [i, i + 5].some((j) => [4, 9].some((k) => has("cord", "M\u03A9", j, k)));
    if (["feed", "lug", "good", "verify"].includes(kind)) {
      check("Field \xB7 A excitation \xB7 V", "field", "V", 0, 1);
      if (kind !== "feed") check("Field \xB7 B excitation \xB7 V", "field", "V", 5, 6);
    }
    if (kind === "verify") check("Field \xB7 A signal \xB7 empty \xB7 mV", "field", "mV", 2, 3, 0);
    if (["good", "verify"].includes(kind)) check("Field \xB7 A signal \xB7 half load \xB7 mV", "field", "mV", 2, 3, 0.5);
    if (["open", "flex", "feed", "lug", "reverse", "shunt", "weak", "zero", "good"].includes(kind)) span2();
    if (["partial", "bridge", "good"].includes(kind)) {
      check("Cell \xB7 B E+ to E\u2212 \xB7 \u03A9", "cell", "\u03A9", 5, 6);
      check("Cell \xB7 B S+ to S\u2212 \xB7 \u03A9", "cell", "\u03A9", 7, 8);
    }
    const target = pin == null ? "suspect wire" : pins[pin];
    switch (kind) {
      case "lug":
        possible("Cord \xB7 " + (pin == null ? "suspect excitation wire" : target) + " A\u2013B \xB7 \u03A9", (i) => continuity(i), [0, 1]);
        break;
      case "open":
        possible("Cord \xB7 " + target + " A\u2013B relaxed \xB7 \u03A9", (i) => continuity(i, false));
        break;
      case "flex":
        possible("Cord \xB7 " + target + " A\u2013B relaxed AND flexed \xB7 \u03A9", (i) => continuity(i, true) && continuity(i, false));
        break;
      case "reverse":
        check("Cord \xB7 A S+ to B S\u2212 \xB7 \u03A9", "cord", "\u03A9", 2, 8);
        check("Cord \xB7 A S\u2212 to B S+ \xB7 \u03A9", "cord", "\u03A9", 3, 7);
        break;
      case "shunt":
        add("Cord \xB7 S+ to S\u2212 \xB7 \u03A9", has("cord", "\u03A9", 2, 3) || has("cord", "\u03A9", 7, 8));
        break;
      case "wet":
        body();
        possible("Cord \xB7 " + target + " to SH \xB7 M\u03A9", insulation);
        break;
      case "leak":
        add("Cell \xB7 bridge to body SH \xB7 M\u03A9", wires.some((i) => has("cell", "M\u03A9", 5 + i, 9)));
        break;
      case "good":
        body();
        for (const i of wires) {
          add("Cord \xB7 " + paths(i) + " flexed \xB7 \u03A9", continuity(i, true));
          add("Cord \xB7 " + pins[i] + " to SH \xB7 M\u03A9", insulation(i));
        }
    }
    return list;
  }
  var evidence = (t, records) => plan(t.kind, records, t.pin).every((x) => x.ok);
  function response(records, rig) {
    const i = rig === "cell" ? 5 : 0;
    const signed = (mode, a, load2) => {
      const r = measured(records, rig, mode, a, a + 1, load2);
      return typeof r?.val === "number" ? r.val * (r.red === a ? 1 : -1) : NaN;
    };
    const v = signed("V", 5), zero2 = signed("mV", i + 2, 0), half = signed("mV", i + 2, 0.5);
    if (!v || !Number.isFinite(zero2 + half)) return null;
    return { zero: zero2 / v, rated: 2 * (half - zero2) / v };
  }
  function verifyPlan(original, records) {
    const items = plan("verify", records);
    const { kind, pin } = original;
    if (["leak", "wet", "flex", "open", "reverse", "shunt", "partial", "bridge"].includes(kind))
      items.push(...plan(kind, records, pin).filter((x) => !x.label.startsWith("Cell \xB7 B signal") && !x.label.includes("excitation")));
    return items;
  }

  // src/lab/lab.css
  var lab_default = ".lc{position:fixed;inset:0;overflow:auto;background:radial-gradient(ellipse at 22% 30%,#263334,#101719 69%);padding:18px max(16px,calc(50vw - 573px)) 44px;color:#edf1ed;font:14px/1.4 system-ui}\n.lc *{box-sizing:border-box}\n.lc-nav,.lc-job,.lc-rail,.lc-leads,.lc-choice,.lc-modes,.lc-row{display:flex;gap:7px;align-items:center}\n.lc-nav{padding-bottom:13px;border-bottom:1px solid #425153;flex-wrap:wrap}\n.lc-nav b,.lc small,.lc button,.lc-meter,.lc-score{font:700 12px/1.35 Consolas,monospace}\n.lc-nav b{letter-spacing:.09em;margin-left:8px}\n.lc-nav em,.lc small{color:#f6b85a;font-style:normal;letter-spacing:.09em}\n.lc-score{margin-left:auto;color:#a8c8bf}\n.lc button,.lc select{background:linear-gradient(#2c383c,#1b2529);border:1px solid #4a595d;border-radius:6px;color:#ecf0ef;cursor:pointer;padding:9px 11px;box-shadow:0 2px 3px #0005}\n.lc button:hover{border-color:#ffb749}.lc button:active{transform:translateY(1px)}\n.lc button.lit,.lc [data-do=keep]{color:#14221e;background:#9adfc0;border-color:#b2f2cb}\n.lc button:disabled{opacity:.45;cursor:default}\n.lc-job{justify-content:space-between;margin:20px 0}\n.lc-job h2{font:650 clamp(17px,2vw,23px)/1.25 system-ui;letter-spacing:-.025em;margin:5px 0}\n.lc-cols{display:grid;grid-template-columns:minmax(0,2.4fr) minmax(280px,1fr);gap:22px}\n.lc-cols>section,.lc-cols>aside{min-width:0}\n.lc-rail button,.lc-modes button,.lc-choice button,.lc-leads button{flex:1;padding:10px 3px}\n.lc-desc,.lc-tips,.lc-card p,.lc-log p{font-size:13px;color:#bfd0d0;margin:10px 0}\n.lc-instrument{position:relative;display:grid;grid-template-columns:1.85fr 1fr;gap:14px;align-items:stretch}\n.lc-wire{inset:0;position:absolute;pointer-events:none;overflow:visible}\n.lc-board,.lc-card,.lc-notes,.lc-verdict{background:#141d20;border:1px solid #415052;border-radius:10px;padding:16px}\n.lc-board{background:repeating-linear-gradient(90deg,#ffffff04 0 1px,transparent 1px 19px),linear-gradient(120deg,#1d4137,#10241f);border:6px solid #465457;box-shadow:inset 0 0 15px #0009,0 3px 6px #0005;display:flex;flex-direction:column;justify-content:center}\n.lc-row{margin-top:7px}\n.lc .post{flex:1;min-width:0;background:linear-gradient(#29322f,#111b19);padding:9px 0 5px;border-top:5px solid var(--wire);color:#dbe2dc}\n.lc .post span{display:block;width:32px;height:32px;margin:auto auto 6px;border-radius:50%;box-shadow:0 2px 4px #000,inset 0 1px 2px #fff8;background:linear-gradient(135deg,transparent 44%,#4e300e 45% 53%,#fce497 54% 57%,transparent 58%),linear-gradient(115deg,#87511a,#f7d789,#a7742c)}\n.lc-link{margin:14px 0 10px;border-block:1px solid #557769;padding:6px;color:#a9c6b6;text-align:center;font:700 11px monospace;letter-spacing:.17em}\n.lc-meter{background:linear-gradient(125deg,#ffbf32,#d89713);padding:15px;border:3px solid #453619;border-radius:14px;color:#25200d;box-shadow:inset 0 2px #ffe283,0 4px 12px #0005}\n.lc-lcd{background:#aeb898;border:5px solid #242a25;padding:9px;margin:12px 0 14px;box-shadow:inset 2px 3px 7px #39492b99;border-radius:6px}\n.lc-lcd small{color:#30392a;letter-spacing:0}\n.lc output{display:block;text-align:right;font:700 clamp(18px,2vw,29px) Consolas,monospace;white-space:nowrap;margin-top:6px;color:#172518}\n.lc .lc-modes .lit{color:#151b19;background:#fff2c6;border-color:#42320c}\n.lc-leads{margin:12px 0 24px}.lc-leads button{touch-action:none;cursor:grab}\n.lc-leads [data-lead=red],.lc-leads [data-lead=red].lit{background:#aa251e;color:white}\n.lc-leads [data-lead=black],.lc-leads [data-lead=black].lit{background:#182125;color:white}\n.lc-leads button.lit{outline:2px solid white}\n.lc .lc-save{width:100%;background:#262c2c}\n.lc-ops{margin-top:14px}.lc-card{margin-top:14px}.lc-card p{margin:5px 0}.lc summary{cursor:pointer;color:#ffca75;margin-top:10px}\n.lc-log{max-height:285px;overflow:auto;margin-top:10px}.lc-log div{padding:9px 0;border-top:1px solid #354448;font:13px monospace}.lc-log b{float:right;color:#b5efd4}.lc-log small{color:#94aaa8;font-size:11px}\n.lc-verdict{margin-top:14px}.lc select{width:100%;margin:12px 0;background:#263235;font-size:13px}.lc-result{margin-top:10px}.lc-result h3{color:#ffc269;font-size:16px}\n.lc [hidden]{display:none!important}\n@media(max-width:910px){.lc-cols{grid-template-columns:1fr}.lc-score{order:4;width:100%}.lc-nav button:last-child{margin-left:auto}}\n@media(max-width:610px){.lc{padding:10px}.lc-instrument{grid-template-columns:1fr}.lc-board,.lc-meter{padding:10px}.lc-link{margin:6px 0;padding:2px}.lc .post span{width:25px;height:25px}.lc .post{padding:4px 0}.lc-meter{display:grid;grid-template-columns:1fr 1fr;gap:9px}.lc-meter>b{display:none}.lc-lcd,.lc-leads{margin:0}.lc-modes{display:grid;grid-template-columns:1fr 1fr;gap:4px}.lc-rail{flex-wrap:wrap}.lc-rail button{min-width:72px}.lc button{font-size:11px}.lc-nav b{font-size:10px;margin:0}.lc-desc,.lc-tips{font-size:12px}.lc-job{margin:10px 0}.lc-job button{flex:none}.lc-wire{opacity:.82}}\n.lc-analysis{display:flex;align-items:center;gap:8px 18px;flex-wrap:wrap;border-left:3px solid #72bb9a;background:#0f181b;padding:10px 12px;font:12px/1.5 monospace;color:#c4d2d0}\n.lc-proof{margin:0 0 14px;color:#bccbc9;font-size:12px}.lc-proof summary{margin-top:0}.lc-proof>div{margin-top:9px;line-height:1.7}\n.lc .pass{color:#94dfb5}.lc .miss{color:#ff977b}.lc-result p{margin:9px 0}.lc-result [data-do=repair]{border-color:#87d8b4;color:#a9ecc7;width:100%}\n.lc-meter,.lc-lcd{min-width:0}.lc output{font-size:clamp(17px,1.8vw,26px)}\n@media(max-width:610px){.lc output{font-size:clamp(15px,4.65vw,22px)}.lc-lcd{padding:5px}.lc-lcd small{font-size:10px}.lc-log{max-height:135px}}\r\n.lc-compare{margin-top:14px;background:#121b1e;padding:12px;border:1px solid #415052;border-radius:9px}\n.lc-table{display:grid;grid-template-columns:1.35fr 1fr 1fr;max-height:185px;overflow:auto;font:12px/1.5 monospace;margin-top:8px}\n.lc-table>*{padding:6px 3px;border-top:1px solid #374449;overflow-wrap:anywhere}\n.lc-table>b{position:sticky;top:0;background:#1b282c;color:#e9ece4}\n.lc-compare p{font-size:11px;color:#adbfbd;margin:8px 0 0}\r\n";

  // src/lab/lab.js
  function lab(host, back=()=>{}, options={}) {
    // Pick an actual seed for requested faults so the displayed code always replays.
    function matchSeed(seed,kind) {
      seed=seed>>>0;
      if (Object.prototype.hasOwnProperty.call(faults,kind)) {
        while(ticket(seed).kind!==kind) seed=(seed+1)>>>0;
      }
      return seed;
    }
    let active=true, audio, muted=true;
    try { muted=localStorage.getItem("dw-lab-sound")!=="on"; } catch {}
    function clickSound(type) {
      if(muted) return;
      try {
        if(!audio) audio=new (window.AudioContext||window.webkitAudioContext)();
        if(audio.state==="suspended") audio.resume().catch(()=>{});
        const k=audio.currentTime;
        const tap=(hz,ms,decay,amplitude)=>{
          const src=audio.createOscillator(), out=audio.createGain(), at=k+ms/1000;
          src.type=type==="weight"?"triangle":"sine";
          src.frequency.setValueAtTime(hz,at);
          src.frequency.exponentialRampToValueAtTime(hz*.55,at+decay);
          out.gain.setValueAtTime(amplitude,at);out.gain.exponentialRampToValueAtTime(.0001,at+decay);
          src.connect(out);out.connect(audio.destination);src.start(at);src.stop(at+decay);
        };
        if(type==="weight"){tap(110,35,.24,.19);tap(520,35,.075,.075);tap(180,75,.09,.06)}
        else if(type==="detent"){tap(1020,0,.025,.07);tap(720,29,.045,.09)}
        else tap(1450,0,.032,.05);
      } catch {}
    }
    function cleanup(){
      if(!active)return;
      active=false;controller.abort();audio?.close().catch(()=>{});host.replaceChildren();
    }
    const fresh = () => crypto.getRandomValues(new Uint32Array(1))[0];
    let original, verifying, t, s, log2, lead, done, stats2 = { calls: 0, correct: 0, waste: 0 }, drag = null;
    const key2 = "dw-fusion-electrical-v1";
    try {
      Object.assign(stats2, JSON.parse(localStorage.getItem(key2) || "{}"));
    } catch {
    }
    const q = (x) => host.querySelector(x);
    const buttons = (group, items) => items.map(([id, label]) => "<button data-" + group + '="' + id + '">' + label + "</button>").join("");
    const row = (base) => pins.map((n, i) => '<button class="post" data-pin="' + (base + i) + '" style="--wire:' + ["#ea5340", "#101215", "#54c786", "#eeeadd", "#97a4b0"][i] + '"><span></span>' + n + "</button>").join("");
    
    let head;
    function resetHead(){
      s.lift=0;
      // As-found calibration is based on the healthy version of the installed circuit.
      // Nonzero lead resistance, bridge offset and factory gain are part of that baseline.
      const ref={...t,kind:"good"};
      const baseline=load=>{
        const v=energized(ref,{...s,load,rig:"field",red:null,black:null});
        return (v[2]-v[3])*1e3;
      };
      const zero=baseline(0);
      head={zero,tare:null,div:1,scale:t.cap/(baseline(1)-zero),edit:"",entry:"",msg:""};
    }
    function signal(){
      if(s.rig!=="field" || !s.power)return null;
      const v=energized(t,s);
      if([2,3,5,6].some(i=>v[i]==null)||v[5]-v[6]<.001)return null;
      const mv=(v[2]-v[3])*1000;
      return Math.abs(mv)>600?"RANGE":mv;
    }
    function press(key){
      const h=head,m=signal(), valid=typeof m==="number";
      h.msg="";
      if(key==="PWR"){s.power=!s.power;h.edit=h.entry="";h.tare=null;return}
      if(key==="ESC"){h.edit=h.entry="";return}
      if(key==="SET"||key==="SPAN"){
        h.edit=key;h.entry="";return;
      }
      if(h.edit){
        if(key==="CLR")h.entry="";
        else if(/^\d$/.test(key)&&h.entry.length<6)h.entry+=key;
        else if(key==="ENT"){
          const n=+h.entry;
          if(h.edit==="SET"){
            if(![1,2,5,10,20].includes(n)){h.msg="Use 1, 2, 5, 10 or 20 lb";return}
            h.div=n;
          }else{
            if(!valid||m-h.zero<0.01||!s.load||n!==s.load*t.cap){h.msg="Check signal, load and entry";return}
            h.scale=n/(m-h.zero);h.tare=null;
          }
          h.entry=h.edit="";h.msg="Saved";
        }
        return;
      }
      if(key==="CLR"){h.tare=null;return}
      if(!valid)return;
      if(key==="ZERO"){
        if(s.load||Math.abs(m*h.scale)>t.cap*.1){h.msg="Zero refused · check empty deck";return}
        h.zero=m;h.tare=null;
      }
      if(key==="TARE"){
        const gross=(m-h.zero)*h.scale;
        if(gross<0||gross>t.cap){h.msg="Tare refused · check gross";return}
        h.tare=gross;
      }
    }
    function paintHead(){
      const h=head,field=s.rig==="field",live=field&&s.power,m=signal();
      const w=Math.round(((m-h.zero)*h.scale-(h.tare??0))/h.div)*h.div;
      const display=!field?"ISOLATED":!live?"OFF":h.edit?h.entry||"—":m===null?"OPEN":typeof m!=="number"||Math.abs(w)>t.cap*1.05?"RANGE":String(w);
      q(".dw-num").textContent=display;
      q(".dw-glass").classList.toggle("dw-dim",!live);
      q(".dw-glass").classList.toggle("dw-error",live&&(display==="OPEN"||display==="RANGE"));
      q(".dw-lamp").classList.toggle("on",live);
      q(".dw-state").textContent=!live?"FIELD INPUT":h.edit==="SET"?"DIVISION · LB":h.edit?"SPAN WT · LB":(h.tare===null?"GROSS":"NET")+"   ·   lb   ×   "+h.div;
      q(".dw-help").textContent=h.msg||(!field?"Return to Field circuit":!live?"PWR to start":h.edit==="SET"?"Enter division in lb → ENT":h.edit?"Enter test weight → ENT": "SET  division    /    CLR  gross");
      q(".dw-mass").textContent=s.load*t.cap+" lb";
      q(".dw-load").style.opacity=s.load?1:0;
      q(".dw-load").setAttribute("transform",s.load===.25?"translate(63 20) scale(.65)":"");
      host.querySelectorAll("[data-head]").forEach(b=>b.disabled=!field||(!live&&b.dataset.head!=="PWR"));
      host.querySelectorAll("[data-lift]").forEach((b,i)=>{
        const loose=!!(s.lift&(1<<i));b.disabled=!field;
        b.setAttribute("aria-pressed",String(loose));b.textContent=(loose?"↥ ":"↓ ")+pins[i];
        b.title=(loose?"Reconnect ":"Lift ")+pins[i];
        b.setAttribute("aria-label",b.title);
        q('[data-pin="'+i+'"]').classList.toggle("lifted",loose);
      });
      if(s.lift){q("[data-do=save]").disabled=true;q(".lc-tips").textContent="Wire lifted at A. Reconnect to record evidence."}
    }
    function start2(seed = fresh()) {
      verifying = false;
      drag = null;
      original = t = ticket(seed);
      if(options.label && options.fixture)Object.assign(t,options.fixture);
      s = { rig: "field", mode: "V", red: null, black: null, power: true, flex: false, load: 0 };
      lead = "red";
      done = false;
      log2 = [];
      resetHead(); const code = seed.toString(16).toUpperCase().padStart(8, "0");
      const text = { flex: "The reading cuts out when the cord moves.", wet: "The operator reported trouble after washdown.", leak: "The operator reported trouble after washdown.", reverse: "The reading runs backwards after a cable change.", bridge: "The indicator went out of range.", partial: "The display is way off with nothing on the fixture.", zero: "The display is way off with nothing on the fixture.", open: "The indicator lost the signal during the last shift.", good: ["The operator reported trouble after washdown.", "Our check weight is reading light. Do we need a new cell?", "The reading cuts out when the cord moves."][seed % 3] };
      host.innerHTML = `<style>${lab_default}
.lc .dw-rack{display:grid;grid-template-columns:1.25fr 1fr;gap:16px;margin:0 0 16px}
.lc .dw-face{display:grid;grid-template-columns:minmax(0,1fr) 39%;gap:12px;padding:14px;border:2px outset #bcc7ca;border-radius:12px;background:repeating-linear-gradient(0deg,#00000009 0 1px,transparent 1px 3px),linear-gradient(115deg,#87969c,#d8dedf 38%,#829198);box-shadow:0 5px 0 #475258,0 8px 13px #0006;color:#17262b;font:bold 12px Consolas,monospace}
.dw-glass{margin:6px 0;background:linear-gradient(160deg,#1b2f2c,#071011 58%);border:4px inset #526267;padding:6px 10px;color:#94f9c7;box-shadow:inset 0 2px 6px #000;border-radius:6px}
.dw-num{display:block;font: bold clamp(27px,3.5vw,49px)/1.1 Consolas,monospace;text-align:right;text-shadow:0 0 9px #49ff9880;letter-spacing:-.04em}
.dw-help{font-size:11px;min-height:16px}
.dw-pad button:nth-last-child(-n+2){grid-column:span 2}.dw-keys,.dw-pad{display:grid;grid-template-columns:repeat(4,1fr);gap:5px}
.lc .dw-face button{padding:5px 0;border-color:#222f34;border-radius:5px;box-shadow:0 2px 0 #101d22;font-size:12px}
.lc .dw-face button:active{transform:translateY(2px);box-shadow:none}
.lc [data-head=PWR]{background:#993e2f}.lc [data-head=ENT],.lc [data-head=ZERO]{background:#14625e}
.dw-fixture{background:radial-gradient(ellipse at center,#38484b,#101719);border-radius:9px;border:1px solid #465558;display:grid;grid-template-columns:1fr 120px;align-items:center;padding:8px}
.dw-fixture svg{width:100%;height:155px}.dw-stack{display:grid;gap:5px}
.lc .dw-stack button{padding:7px}
.lc .dw-lifts{display:grid;grid-template-columns:repeat(5,1fr);gap:4px}
.lc .dw-lifts button{padding:4px 0;font-size:11px}
.lc .dw-lifts [aria-pressed=true]{background:#943822;color:white}
.lc .lc-job{margin:10px 0}.lc .lc-nav{padding-bottom:6px}
@media(max-width:950px){.lc .dw-rack{display:contents}.lc .dw-face{position:sticky;top:0;z-index:8;margin-bottom:12px}.dw-fixture{margin-bottom:12px}.dw-fixture svg{height:112px}.dw-stack{grid-template-columns:1fr}.lc .dw-face{padding:8px;gap:6px;grid-template-columns:minmax(0,1fr) 41%}.lc .dw-face button{font-size:10px;min-height:30px}.dw-num{font-size:clamp(21px,5vw,35px)}.dw-glass{padding:6px}.dw-pad,.dw-keys{gap:3px}.dw-help{font-size:10px}}
.lc{z-index:1200;overscroll-behavior:contain;touch-action:pan-y;color-scheme:dark;text-align:left;letter-spacing:normal}
.lc :is(button,select){touch-action:manipulation}
.lc .lc-leads button{touch-action:none}
.lc .dw-face [data-do=reset]{padding:2px 5px;font-size:10px;letter-spacing:.02em;float:right}
.lc .dw-lamp{display:inline-block;width:9px;height:9px;border:1px solid #27322b;background:#39483d;border-radius:50%}
.lc .dw-lamp.on{background:#3af69c;box-shadow:0 0 7px #4dffab}
.lc .dw-glass.dw-error{color:#ffb876;text-shadow:none}
.lc .dw-glass.dw-dim{color:#9cb0aa;text-shadow:none}
.lc .dw-num{font-variant-numeric:tabular-nums;line-height:1.04}
.lc .lc-selector{display:flex;align-items:center;gap:10px}
.lc .lc-selector .lc-modes{display:grid;grid-template-columns:1fr 1fr;flex:1;gap:5px}
.lc .lc-selector button{padding:6px 3px}
.lc .lc-selector .lc-dial{position:relative;flex:none;height:64px;width:64px;border-radius:50%;background:repeating-conic-gradient(#181a1d 0deg 6deg,#373d3e 7deg 12deg);border:3px solid #252b2c;box-shadow:0 3px 3px #352700aa,inset 1px 2px #fff3;transform:rotate(var(--turn));transition:transform .16s ease-out;cursor:pointer}
.lc .lc-dial i{display:block;position:absolute;inset:4px;border-radius:50%;background:linear-gradient(100deg,#2f3537,#141719);box-shadow:0 1px 3px #000}
.lc .lc-dial i:after{content:"";position:absolute;inset:0 34%;border-radius:5px;background:linear-gradient(90deg,#242626,#4e5353 45%,#151617);box-shadow:0 2px 2px #000a;border-top:7px solid #fff6de}
.lc .lc-lcd{background:linear-gradient(116deg,#a3b592,#c4d1ad 75%,#a7b999);margin:7px 0 9px;padding:7px}
.lc .lc-lcd output{margin:2px 0 6px}
.lc .lc-gauge{height:7px;background:linear-gradient(90deg,#233526 var(--pct),#253b281e var(--pct));mask:repeating-linear-gradient(90deg,#000 0 calc(3.125% - 1px),transparent calc(3.125% - 1px) 3.125%);transition:background .1s}
.lc .lc-scale{font-size:10px;color:#374633;display:block;text-align:right}
.lc .lc-leads{margin:10px 0 19px}
.lc .lc-leads button:before{content:"";display:inline-block;border-radius:50%;width:10px;height:10px;background:radial-gradient(#141516 31%,#505554 40%,#111 65%);margin-right:5px;box-shadow:0 1px 1px #fff6}
.lc .lc-board.lc-flexed .lc-link{color:#ffcf71;border-color:#ffcf71}
.lc .post.lifted{border-top-color:#777;border-top-style:dashed}
.lc .post.lifted span{transform:rotate(-75deg);filter:brightness(.78)}
.lc .post span{transition:transform .15s}
.lc .lc-wire{z-index:3}
.lc .lc-instrument{grid-template-columns:minmax(0,1.85fr) minmax(232px,1fr)}
.lc .lc-ops{gap:5px}
.lc .lc-notes,.lc .lc-verdict{overflow-wrap:anywhere}
.lc .dw-fixture svg.hit .dw-load{animation:dw-drop .36s ease-out}
@keyframes dw-drop{0%{translate:0 -27px}34%{translate:0 3px}55%{translate:0 -3px}82%{translate:0 1px}100%{translate:0 0}}
.lc .lc-job h2{margin:4px 0;color:#eef5f2}
.lc .lc-job small{font-size:11px}
.lc .lc-nav button,.lc .lc-job button{min-height:34px}
.lc .lc-job{gap:12px}
.lc .lc-result{scroll-margin-top:195px}
@media(max-width:610px){
.lc .lc-instrument{grid-template-columns:minmax(0,1fr);gap:8px}
.lc .lc-meter{grid-template-columns:minmax(0,1.13fr) minmax(0,1fr);gap:9px}
.lc .lc-lcd,.lc .lc-leads{margin:0}
.lc .lc-lcd output{font-size:clamp(14px,4vw,21px)}
.lc .lc-lcd small{font-size:10px}
.lc .lc-selector .lc-dial{width:44px;height:44px}
.lc .lc-selector{gap:4px}
.lc .lc-selector .lc-modes{gap:3px}
.lc .lc-selector .lc-modes button{font-size:11px;padding:9px 0}
.lc .lc-ops button{flex:1 1 42%;min-height:38px}
.lc .lc-nav{gap:5px}
.lc .lc-nav b{width:100%;order:-1;letter-spacing:.15em}
.lc .lc-score{order:5}
.lc .lc-nav button:last-child{margin-left:auto}
.lc .lc-job h2{font-size:15px}
.lc .lc-desc{line-height:1.3}
.lc .dw-fixture{padding:4px 6px;margin-bottom:7px;grid-template-columns:minmax(0,1fr) 105px}
.lc .dw-fixture svg{width:100%;height:auto}
.lc .dw-stack{gap:3px}
.lc .dw-stack button{min-height:31px;padding:4px}
.lc .dw-stack small{font-size:10px}
.lc .dw-face{top:-8px;margin-bottom:9px}
.lc .dw-face [data-do=reset]{font-size:9px;min-height:19px}
.lc .dw-face .dw-help{font-size:9px;line-height:13px;min-height:15px}
.lc .dw-lifts button{min-height:30px}
.lc .lc-board{border-width:4px}
.lc .dw-face button{min-height:32px}
.lc .lc-job button{padding:6px}
.lc .dw-state{font-size:11px}
}
@media(max-height:490px){.lc .dw-face{position:static}}
@media(prefers-reduced-motion:reduce){.lc .dw-fixture svg.hit .dw-load{animation:none}.lc .lc-dial,.lc .post span{transition:none}}

</style><div class="lc">
  <div class="lc-nav"><button data-do="back">\u2190 Menu</button><b>DEADWEIGHT <em>/</em> LOAD CELL LAB</b><span class="lc-score"></span><button data-do="sound"></button><button data-do="new">New case \u2197</button></div>
  <div class="lc-job"><div><small>BENCH TICKET &nbsp; ${code}</small><h2>${text[t.kind] || "Our check weight is reading light. Do we need a new cell?"}</h2></div><button data-do="replay">Load code</button></div>
  
  <div class="dw-rack"><div class="dw-face">
    <div><span class="dw-lamp"></span> DW-510 &nbsp; <button data-do="reset" title="Restore as-found calibration">RESET CAL</button>
    <div class="dw-glass"><span class="dw-state"></span><span class="dw-num" aria-live="polite"></span></div>
    <div class="dw-help"></div>
    <div class="dw-keys">${buttons("head",["PWR","ZERO","TARE","SPAN"].map(k=>[k,k]))}</div></div>
    <div class="dw-pad">${buttons("head","7 8 9 SET 4 5 6 ESC 1 2 3 CLR 0 ENT".split(" ").map(k=>[k,k]))}</div>
  </div>
  <div class="dw-fixture"><svg viewBox="0 0 360 170" role="img" aria-label="Single point test scale with exposed load cell">
    <defs><linearGradient id="dw-steel" x2="0.15" y2="1"><stop stop-color="#71848e"/><stop offset=".44" stop-color="#e4edee"/><stop offset="1" stop-color="#809099"/></linearGradient></defs>
    <ellipse cx="174" cy="145" rx="156" ry="19" fill="#0005"/>
    <path d="M44 132H284L321 112H81Z" fill="url(#dw-steel)"/><path d="M44 132H284V144H44Z" fill="#526369"/>
    <path d="M284 132L321 112V124L284 144Z" fill="#364548"/>
    <path d="M88 124V113H131V124M218 93V79H261V93" fill="#263238" stroke="#97a4ac"/>
    <rect x="86" y="90" width="178" height="27" rx="3" fill="url(#dw-steel)"/>
    <g fill="#192528"><circle cx="141" cy="104" r="9"/><circle cx="209" cy="104" r="9"/><rect x="141" y="99" width="68" height="10"/></g>
    <path d="M86 104Q12 99 23 153" stroke="#090f11" stroke-width="7" fill="none"/>
    <path d="M29 69H285L333 43H77Z" fill="url(#dw-steel)"/><path d="M29 69H285V81H29Z" fill="#748892"/><path d="M285 69L333 43V55L285 81Z" fill="#46565b"/>
    <g class="dw-load"><rect x="113" y="18" width="134" height="40" rx="5" fill="#ce862a" stroke="#ffc563"/><path d="M157 18V7H203V18" stroke="#f7bd56" fill="none" stroke-width="7"/>
    <text class="dw-mass" x="180" y="44" text-anchor="middle" font-size="18" font-weight="bold" fill="#302413"></text></g>
  </svg><div class="dw-stack"><small>${t.cap} LB CELL</small>${buttons("load", [[0, "Empty"], [0.25, t.cap * 0.25 + " lb"], [0.5, t.cap * 0.5 + " lb"]])}</div></div></div>
  <div class="lc-cols"><section>
  <div class="lc-rail">${buttons("rig", [["field", "Field circuit"], ["cell", "Cell only"], ["cord", "Cable only"]])}</div>
  <div class="lc-desc"></div>
  <div class="lc-instrument">
  <div class="lc-board"><small>A &nbsp; / &nbsp; J-BOX · TAP ↓ TO LIFT / RESEAT</small><div class="dw-lifts">${buttons("lift",pins.map((k,i)=>[i,k]))}</div><div class="lc-row">${row(0)}</div>
  <div class="lc-link"></div>
  <small>B &nbsp; / &nbsp; CELL END</small><div class="lc-row">${row(5)}</div></div>
  <div class="lc-meter"><b>DW &nbsp; 87 &nbsp; / &nbsp; DMM</b><div class="lc-lcd"><small></small><output aria-live="polite"></output><div class="lc-gauge"></div><span class="lc-scale"></span></div>
  <div class="lc-selector"><button data-do="dial" class="lc-dial"><i></i></button>
  <div class="lc-modes">${buttons("mode", ["V", "mV", "\u03A9", "M\u03A9"].map((x) => [x, x]))}</div>
  </div><div class="lc-leads">${buttons("lead", [["red", "+ RED"], ["black", "COM"]])}</div>
  <button class="lc-save" data-do="save">Record reading</button></div>
  <svg class="lc-wire" width="100%" height="100%"></svg></div>
  <div class="lc-rail lc-ops"><button data-do="power"></button><button data-do="flex"></button><button data-do="park">Park leads</button><button data-do="restore">Reseat all</button></div>
  <div class="lc-tips" role="status"></div>
  <div class="lc-analysis"></div><div class="lc-compare" hidden></div>
  <div class="lc-card"><small>FIXTURE CARD &nbsp; / &nbsp; FOUR-WIRE \u2022 DETACHABLE CORD</small>
  <p>${t.cap.toLocaleString("en-US")} lb &nbsp; \xB7 &nbsp; ${t.rated.toFixed(3)} mV/V \xB1 0.5% &nbsp; \xB7 &nbsp; ${t.source} V DC &nbsp; \xB7 &nbsp; Zero \xB1 0.02 mV/V</p>
  <p>Input ${t.rin} \xB1 1 \u03A9 &nbsp; \xB7 &nbsp; Output 350 \xB1 1 \u03A9 &nbsp; \xB7 &nbsp; Cord &lt; 1 \u03A9 / wire &nbsp; \xB7 &nbsp; Body &gt; 40 M\u03A9</p>
  <details><summary>Test procedure &amp; proof requirements</summary>
  <p>The indicator starts calibrated to the healthy installed fixture. RESET CAL restores that baseline. SET chooses a division of 1, 2, 5, 10 or 20 lb. For calibration, empty the fixture and press ZERO. Apply a test weight, press SPAN, enter its weight in lb and press ENT. Use ESC to cancel. The bar graph saturates at the marked scale. Read the digits for the full measurement.</p><p>Tap a terminal for red, then another for COM. Tap a lead to move it. Record each measurement you want considered. OL means beyond the selected range. Use M\u03A9 for insulation. The fixture bonds SH to the cell body in Cell only.</p>
  <p>Check A and B excitation on the field circuit. In Cell only, record B excitation in V and B signal in mV at empty and half load. Expected change at half load is ${t.source * t.rated / 2} mV. Divide the change by excitation and 0.5 to find mV/V.</p>
  <p>With power off, record both bridge pairs in \u03A9 and E+ to SH in M\u03A9. For a cable fault prove the affected path end to end, both states for an intermittent, both crossed paths for polarity. For leakage compare cord and cell separately. For a joint, show the affected wire passes alone.</p>
  <p>To clear the whole fixture also record A signal at half load, all four cable paths flexed and all four to SH in M\u03A9. This trainer models one fault or a healthy return per case. Limits belong to this simulated fixture.</p></details></div></section>
  <aside><div class="lc-notes"><small>RECORDED EVIDENCE</small><div class="lc-log"></div></div>
  <div class="lc-verdict"><small>YOUR DIAGNOSIS</small><select aria-label="Diagnosis"><option value="">Choose a finding\u2026</option>${Object.entries(faults).map(([k, v]) => '<option value="' + k + '">' + v[0] + "</option>").join("")}</select>
  <details class="lc-proof"><summary>Test plan</summary><div></div></details>
  <div class="lc-choice"><button data-do="keep">Keep cell</button><button data-do="replace">Replace \xB7 $385</button></div>
  <div class="lc-result" role="status"></div></div></aside></div></div>`;
      if(options.label){
        q(".lc-job small").textContent="LINKED BENCH TEST";
        q(".lc-job h2").textContent=options.label;
        q("[data-do=back]").textContent="← Return to bay";
        q("[data-do=new]").hidden=q("[data-do=replay]").hidden=true;
      }
      draw();
    }
    const fmt = (val, mode) => typeof val === "number" ? val.toFixed(mode === "\u03A9" ? 2 : 3) + " " + mode : val;
    const pin = (i) => i == null ? "\u2014" : (i < 5 ? "A " : "B ") + pins[i % 5];
    function wires2() {
      const svg = q(".lc-wire"), r = svg.getBoundingClientRect();
      const pt = (el) => {
        let a = el.getBoundingClientRect();
        return [a.x + a.width / 2 - r.x, a.y + a.height / 2 - r.y];
      };
      svg.innerHTML = ["black", "red"].map((k) => {
        const [x, y] = pt(q('[data-lead="' + k + '"]'));
        const end = drag?.lead === k ? [drag.x - r.x, drag.y - r.y] : s[k] != null ? pt(q('[data-pin="' + s[k] + '"] span')) : null;
        if (!end) return "";
        const [a,b]=end;
        const color = k === "red" ? "#f54c3c" : "#151619";
        const tilt=k==="red"?-24:24;
        const shaft='<g transform="translate('+a+' '+b+') rotate('+tilt+')"><path d="M0 0V17" stroke="#dfe8e7" stroke-width="3"/><rect x="-5" y="14" width="10" height="28" rx="4" fill="'+color+'" stroke="#aaa" stroke-width=".8"/><rect x="-8" y="15" width="16" height="4" rx="2" fill="'+color+'"/><path d="M-2 21V37" stroke="white" opacity=".4" stroke-width="1.7"/></g>';
        const angle=tilt*Math.PI/180, bx=a-39*Math.sin(angle), by=b+39*Math.cos(angle);
        const curve="M"+x+" "+(y+12)+" C"+(x-35)+" "+(y+70)+" "+bx+" "+(by+52)+" "+bx+" "+by;
        return '<path d="'+curve+'" fill="none" stroke="#0006" stroke-width="7"/><path d="'+curve+'" fill="none" stroke="'+color+'" stroke-width="4"/>'+shaft;
      }).join("");
    }
    function draw() {
      const val = read(t, s), cord = s.rig === "cord", cell2 = s.rig === "cell";
      const modeIndex=["V","mV","Ω","MΩ"].indexOf(s.mode);
      const fraction=typeof val==="number"? Math.min(1,Math.abs(val)/[20,40,500,40][modeIndex]):val==="OL"||val==="RANGE"?1:0;
      const gauge=q(".lc-gauge");
      gauge.style.setProperty("--pct",Math.round(fraction*32)/32*100+"%");
      q(".lc-scale").textContent="0 ─── "+["20 V","40 mV","500 Ω","40 MΩ"][modeIndex];
      q(".lc-dial").style.setProperty("--turn",(-65+modeIndex*43)+"deg");
      q(".lc-dial").setAttribute("aria-label",s.mode+" selected. Rotate meter range");
      q("[data-do=sound]").textContent=muted?"Audio off":"Audio on";
      q("[data-do=sound]").setAttribute("aria-pressed",String(!muted));
      q("[data-do=park]").disabled=s.red==null&&s.black==null;
      q("[data-do=restore]").disabled=!s.lift&&!s.flex;
      q("[data-do=reset]").disabled=s.rig!=="field"||!s.power;
      q(".lc-board").classList.toggle("lc-flexed",s.flex);
      q(".lc-score").textContent = stats2.correct + " / " + stats2.calls + " proven   \xB7   $" + stats2.waste + " wasted";
      q(".lc-desc").textContent = cell2 ? "Cord removed. Independent bench supply at B. SH is bonded to the cell body." : cord ? "Cord disconnected at both ends. Check A to B continuity and conductor isolation." : "A supplies the detachable cord. B is at the cell plug. Compare both ends under load.";
      q(".lc-link").textContent = cell2 ? "BENCH SUPPLY  \u2193" : cord ? "DETACHED CORD" : "INSTALLED CORD";
      for (const g of ["mode", "lead", "rig", "load"]) host.querySelectorAll("[data-" + g + "]").forEach((b) => {
        b.classList.toggle("lit", b.dataset[g] === String(g === "lead" ? lead : s[g]));
        if (g === "load") b.disabled = cord;
      });
      host.querySelectorAll("[data-pin]").forEach((b) => b.disabled = cell2 && +b.dataset.pin < 5);
      const power = q("[data-do=power]");
      power.disabled = cord;
      power.textContent = cord?"Isolated":(cell2?"Bench ":"Field ")+(s.power?"ON":"OFF");
      power.classList.toggle("lit", s.power);
      const flex = q("[data-do=flex]");
      flex.disabled = cell2;
      flex.textContent = s.flex ? "Release cord" : "Flex cord";
      flex.classList.toggle("lit", s.flex);
      q(".lc-lcd small").textContent = s.mode + "   /   " + pin(s.red) + "  \xB7  " + pin(s.black);
      q("output").textContent = fmt(val, s.mode);
      q("[data-do=save]").disabled = done || s.red === s.black || !["OL", "OPEN"].includes(val) && typeof val !== "number" || !s.power && !s.mode.includes("\u03A9");
      q(".lc-tips").textContent = { LIVE: "Switch power off before measuring resistance.", ISOLATE: "Select Cell only or Cable only to isolate the circuit.", RANGE: "Switch to V DC for this reading.", OPEN: "Floating terminal. Check isolated continuity." }[val] || "Tap a post for " + (lead === "red" ? "RED" : "COM") + " or drag a lead to it. Record evidence before deciding.";
      q(".lc-log").innerHTML = log2.slice().reverse().map((r) => "<div><b>" + fmt(r.val, r.mode) + "</b> " + pin(r.red) + " \u2192 " + pin(r.black) + "<br><small>" + r.rig.toUpperCase() + " \xB7 " + (r.rig === "cord" ? "isolated" : r.load * t.cap + " lb") + (r.flex ? " \xB7 flexed" : "") + "</small></div>").join("") || "<p>Start with E+ and E\u2212. Check the supply before condemning the cell.</p>";
      const reading = response(log2, verifying ? "field" : "cell");
      const metric = (label, n, ok) => "<span>" + label + ' <strong class="' + (ok ? "pass" : "miss") + '">' + n.toFixed(4) + "</strong></span>";
      q(".lc-analysis").innerHTML = reading ? "<small>" + (verifying ? "FIELD" : "CELL") + " \xB7 mV/V</small>" + metric("Zero", reading.zero, Math.abs(reading.zero) <= 0.02) + metric("Sensitivity", reading.rated, Math.abs(reading.rated / t.rated - 1) <= 5e-3) : "<small>mV/V</small> Record B excitation in V and " + (verifying ? "A" : "B") + " signal in mV at empty and half load in " + (verifying ? "Field circuit." : "Cell only.");
      const choice = q("select").value;
      const items = verifying ? verifyPlan(original, log2) : choice ? plan(choice, log2, done ? t.pin : null) : [];
      const count = items.filter((x) => x.ok).length;
      const panel = q(".lc-proof");
      panel.hidden = !items.length;
      panel.querySelector("summary").textContent = (verifying ? "Return to service" : done ? "Evidence for actual fault" : "Readings for your diagnosis") + " \xB7 " + count + "/" + items.length;
      panel.querySelector("div").innerHTML = items.map((x) => '<div class="' + (x.ok ? "pass" : "pending") + '">' + (x.ok ? "\u2713 " : "\u25CB ") + x.label + "</div>").join("") + (!done && !verifying ? "<p>Ticks track measurements only. Check the values and the affected conductor yourself.</p>" : "");
      if (verifying) {
        const compare = q(".lc-compare");
        compare.hidden = !log2.length;
        compare.innerHTML = '<small>RETEST \xB7 SAME PROBES AND LOAD</small><div class="lc-table"><b>Measurement</b><b>Before\xB9</b><b>Now</b>' + log2.slice().reverse().map((r) => {
          const before = fmt(read(original, r), r.mode), now = fmt(r.val, r.mode);
          const info = r.rig === "cord" ? r.flex ? "flexed" : "relaxed" : r.load * t.cap + " lb";
          return "<span>" + pin(r.red) + " / " + pin(r.black) + "<br>" + r.rig + " \xB7 " + info + "</span><span>" + before + '</span><span class="' + (now !== before ? "pass" : "") + '">' + now + "</span>";
        }).join("") + "</div><p>\xB9 Before replays the original fault model at each new test setting. Now shows your recorded readings.</p>";
        const ok = count === items.length && reading && Math.abs(reading.zero) <= 0.02 && Math.abs(reading.rated / t.rated - 1) <= 5e-3;
        q(".lc-result").innerHTML = ok ? '<h3 class="pass">Return verified</h3>Field zero and sensitivity pass. Required checks complete.<p><button data-do="new">Next blind case \u2192</button></p>' : "<p>Record fresh readings to verify the repair.</p>";
        if (ok && !done) {
          done = true;
          q("[data-do=save]").disabled = true;
          q(".lc-result").scrollIntoView({ block: "nearest" });
        }
      }
      const saved = log2.some((r) => Object.keys(s).every((k) => r[k] === s[k]));
      const save2 = q("[data-do=save]");
      save2.textContent = saved ? "\u2713 Recorded \xB7 " + log2.length : "Record reading";
      if (saved) save2.disabled = true;
      if(options.label)host.querySelectorAll("[data-do=new]").forEach(btn=>btn.hidden=true);
      paintHead(); wires2();
    }
    function explain() {
      const m = (rig, mode, red, black, load2 = 0, flex = false) => read(t, { rig, mode, red, black, load: load2, flex, power: !mode.includes("\u03A9") });
      const wire = (a, b, flex = false) => fmt(m("cord", "\u03A9", a, b, 0, flex), "\u03A9");
      const i = t.pin, z = m("cell", "mV", 7, 8), half = m("cell", "mV", 7, 8, 0.5);
      switch (t.kind) {
        case "open":
        case "flex":
          return pins[i] + " end to end, relaxed " + wire(i, i + 5) + " and flexed " + wire(i, i + 5, true) + ".";
        case "reverse":
          return "A S+ to B S\u2212 reads " + wire(2, 8) + ". A S\u2212 to B S+ reads " + wire(3, 7) + ".";
        case "shunt":
          return "Isolated cord S+ to S\u2212 reads " + wire(2, 3) + ". Expect OL.";
        case "wet":
        case "leak":
          return "Cord " + pins[i] + " to shield reads " + fmt(m("cord", "M\u03A9", i, 4), "M\u03A9") + ". Cell E+ to body reads " + fmt(m("cell", "M\u03A9", 5, 9), "M\u03A9") + ".";
        case "bridge":
        case "partial":
          return "Isolated input " + fmt(m("cell", "\u03A9", 5, 6), "\u03A9") + " / output " + fmt(m("cell", "\u03A9", 7, 8), "\u03A9") + ". Expected " + t.rin + " / 350 \u03A9.";
        case "feed":
        case "lug":
          return "Installed excitation A " + fmt(m("field", "V", 0, 1), "V") + " \u2192 B " + fmt(m("field", "V", 5, 6), "V") + ". Bench supply " + t.source + " V.";
        default:
          return "Bench zero " + fmt(z, "mV") + " \u2192 half load " + fmt(half, "mV") + ". Response " + ((half - z) * 2 / t.source).toFixed(3) + " mV/V. Rated " + t.rated.toFixed(3) + " mV/V.";
      }
    }
    function decide(replace) {
      const guess = q("select").value, box = q(".lc-result");
      if (!guess) {
        box.textContent = "Choose a diagnosis first.";
        return;
      }
      if (!log2.length) {
        box.textContent = "Record a measurement first.";
        return;
      }
      const bad = internal.includes(t.kind), proof = evidence(t, log2), right = guess === t.kind && bad === replace;
      stats2.calls++;
      if (right && proof) stats2.correct++;
      const loss = replace && !bad ? 385 : 0;
      stats2.waste += loss;
      options.onVerdict?.({right,proof,replace,loss});
      try {
        localStorage.setItem(key2, JSON.stringify(stats2));
      } catch {
      }
      done = true;
      q(".lc-choice").hidden = true;
      q("select").disabled = true;
      const chosen = faults[guess][0] + " \xB7 " + (replace ? "Replace" : "Keep");
      const item = ["open", "flex", "wet", "lug"].includes(t.kind) ? " \xB7 " + pins[t.pin] : "";
      box.innerHTML = "<h3>" + (loss ? "Good cell scrapped \xB7 $385" : right ? proof ? "Diagnosis proven" : "Correct, insufficient proof" : "Diagnosis missed") + "</h3><b>" + faults[t.kind][0] + item + "</b><p>" + faults[t.kind][1] + "</p>" + (bad ? "Replace this cell." : "Keep this cell.") + '<p><button data-do="new">Next blind case \u2192</button></p>';
      box.querySelector("p").insertAdjacentHTML("afterend", "<p>" + explain() + "</p>");
      box.insertAdjacentHTML("afterbegin", "<p>Your call \xB7 " + chosen + "</p>");
      q(".lc-verdict small").textContent = "ACTUAL FINDING";
      q("select").value = t.kind;
      q(".lc-proof").open = !proof;
      box.insertAdjacentHTML("beforeend", '<button data-do="repair">' + repairName() + " \u2192</button>");
      draw();
      box.scrollIntoView({ block: "nearest" });
    }
    function repairName() {
      if (internal.includes(t.kind)) return "Fit a new cell and retest";
      return { good: "Confirm as found", feed: "Restore supply and retest", lug: "Remake joint and retest", reverse: "Correct polarity and retest" }[t.kind] || "Replace cord and retest";
    }
    function repair2() {
      const action = repairName();
      t = { ...original, kind: "good" };
      verifying = true;
      done = false;
      log2 = [];
      lead = "red";
      drag = null;
      Object.assign(s, { rig: "field", mode: "V", power: true, load: 0, red: null, black: null, flex: false });
      resetHead(); q(".lc-job h2").textContent = action + " \xB7 Verify at the field end";
      q(".lc-verdict small").textContent = "POST-SERVICE CHECK";
      q("select").hidden = true;
      q(".lc-proof").open = true;
      q(".lc").scrollTop = 0;
      draw();
    }
    function attach(i) {
      s[lead] = i;
      lead = lead === "red" ? "black" : "red";
      draw();
    }
    const controller = new AbortController(), opt = { signal: controller.signal };
    host.addEventListener("keydown",e=>{
      if(!head.edit||e.target.closest("select,input,textarea")||e.ctrlKey||e.metaKey||e.altKey)return;
      const key=({Enter:"ENT",Escape:"ESC",Backspace:"CLR"})[e.key]||e.key;
      if(!/^(ENT|ESC|CLR|[0-9])$/.test(key))return;
      e.preventDefault();e.stopPropagation();press(key);clickSound("key");draw();
    },opt);
    host.addEventListener("change", (e) => {
      if (e.target.matches("select")) {
        q(".lc-result").textContent = "";
        q(".lc-proof").open = true;
        draw();
      }
    }, opt);
    host.addEventListener("click", (e) => {
      const b = e.target.closest("button");
      if (!b) return;
      const d = b.dataset, a = d.do;
      if (a === "repair" && done && !verifying) return repair2();
      if (a === "back") { cleanup();return back(); }
      if (a==="sound") {
        muted=!muted;
        try {localStorage.setItem("dw-lab-sound",muted?"off":"on");} catch {}
      }
      if(a==="park"){s.red=s.black=null;lead="red"}
      if(a==="restore"){s.lift=0;s.flex=false}
      if(a==="reset"){const lift=s.lift;resetHead();s.lift=lift;head.msg="Baseline restored"}
      clickSound(d.load!=null?"weight":d.mode||d.lift!=null?"detent":"key");
      if(options.label && (a==="new"||a==="replay"))return; if (a === "new") return start2();
      if (a === "replay") {
        const input = prompt("Eight-digit bench code");
        if (input && /^[a-f0-9]{8}$/i.test(input.trim())) start2(parseInt(input, 16));
        else if (input) q(".lc-tips").textContent = "Use eight characters, 0\u20139 or A\u2013F.";
        return;
      }
      if (a === "keep" || a === "replace") {
        if (!done) decide(a === "replace");
        return;
      }
      head.msg="";
      if(d.head){press(d.head);draw();return}
      if(d.lift!=null){s.lift^=1<<Number(d.lift);draw();return}
      if((d.rig&&d.rig!==s.rig)||a==="power"){head.edit=head.entry="";head.tare=null}
      if(d.rig&&d.rig!==s.rig)s.lift=0;
      if(d.pin!=null)return attach(+d.pin);
      if(d.lead && !ignoreClick)lead=d.lead;
      if (d.rig && d.rig !== s.rig) {
        Object.assign(s, { rig: d.rig, power: false, red: null, black: null, flex: false });
        lead = "red";
      }
      if(d.mode)s.mode=d.mode;
      if(a==="dial")s.mode=["V","mV","Ω","MΩ"][(["V","mV","Ω","MΩ"].indexOf(s.mode)+1)%4];
      if (d.load != null){
        s.load=+d.load;
        const deck=q(".dw-fixture svg");
        deck.classList.remove("hit");
        void deck.getBoundingClientRect();
        if(s.load) deck.classList.add("hit");
      }
      if (a === "power") s.power = !s.power;
      if (a === "flex") s.flex = !s.flex;
      if (a === "save") {
        const r = { ...s, val: read(t, s) };
        if (!log2.some((v) => JSON.stringify(v) === JSON.stringify(r))) log2.push(r);
      }
      draw();
    }, opt);
    host.addEventListener("pointerdown", (e) => {
      const b = e.target.closest("[data-lead]");
      if (!b) return;
      drag = { lead: b.dataset.lead, x: e.clientX, y: e.clientY, id: e.pointerId };
      b.setPointerCapture(e.pointerId);
    }, opt);
    host.addEventListener("pointermove", (e) => {
      if (drag && e.pointerId === drag.id) {
        drag.x = e.clientX;
        drag.y = e.clientY;
        wires2();
      }
    }, opt);
    let ignoreClick=false;
    function release(e) {
      if (!drag || drag.id !== e.pointerId) return;
      const b = host.getRootNode().elementFromPoint(e.clientX, e.clientY)?.closest("[data-pin]");
      lead = drag.lead;
      drag = null;
      if(b && host.contains(b) && !b.disabled && e.type==="pointerup"){
        ignoreClick=true; setTimeout(()=>ignoreClick=false,0);
        clickSound("key");attach(+b.dataset.pin);
      }
      else draw();
    }
    host.addEventListener("pointerup", release, opt);
    host.addEventListener("pointercancel", release, opt);
    window.addEventListener("resize", wires2, opt);
    start2(matchSeed(options.seed??fresh(),options.kind));
    return cleanup;
  }

  
window.openFusionLab=lab;
})();
