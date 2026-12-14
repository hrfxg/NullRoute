(() => {
  'use strict';

  const baseDevices = {
    Client1: { type: 'client', ip: '192.168.1.10',  mask: '255.255.255.0', gateway: '192.168.1.1', status: 'online', x: 380, y: 280 },
    Client2: { type: 'client', ip: '192.168.1.20',  mask: '255.255.255.0', gateway: '192.168.1.1', status: 'online', x: 380, y: 400 },
    Client3: { type: 'client', ip: '192.168.1.30',  mask: '255.255.255.0', gateway: '192.168.1.1', status: 'online', x: 380, y: 520 },
    Router:  { type: 'router', ip: '192.168.1.1',   mask: '255.255.255.0', gateway: null,          status: 'online', x: 560, y: 400, route: '192.168.1.100' },
    Server:  { type: 'server', ip: '192.168.1.100', mask: '255.255.255.0', gateway: '192.168.1.1', status: 'online', x: 720, y: 400 }
  };

  const baseLinks = [
    ['Client1', 'Router'],
    ['Client2', 'Router'],
    ['Client3', 'Router'],
    ['Router', 'Server']
  ];

  const network = {
    devices: JSON.parse(JSON.stringify(baseDevices)),
    links: baseLinks.map(pair => pair.slice()),
    selected: null,
    level: 1,
    maxLevel: 8,
    levelComplete: false
  };

  const linkStates = {};

  /* ---------------------------------------------------------
     Level setup
  --------------------------------------------------------- */

  const levelSetup = {
    1: () => {
      network.devices.Client1.gateway = '192.168.2.1';
      network.devices.Client1.status = 'error';
    },
    2: () => {
      network.devices.Client2.mask = '255.255.0.0';
      network.devices.Client2.status = 'error';
    },
    3: () => {
      network.devices.Client3.ip = '10.0.0.30';
      network.devices.Client3.status = 'error';
    },
    4: () => {
      network.devices.Server.status = 'offline';
    },
    5: () => {
      network.devices.Client2.ip = '192.168.1.10';
      network.devices.Client1.status = 'error';
      network.devices.Client2.status = 'error';
    },
    6: () => {
      network.devices.Router.status = 'offline';
    },
    7: () => {
      network.devices.Router.route = null;
      linkStates['Router-Server'] = 'unreachable';
    },
    8: () => {
      network.devices.Unknown = {
        type: 'client', ip: '192.168.1.99', mask: '255.255.255.0',
        gateway: '192.168.1.1', status: 'online', x: 380, y: 160,
        unknown: true
      };
      network.links.push(['Unknown', 'Router']);
    }
  };

  /* ---------------------------------------------------------
     Levels
  --------------------------------------------------------- */

  const levels = {
    1: {
      problem: 'Client1 cannot reach the internet',
      device: 'Client1', field: 'gateway', correct: '192.168.1.1',
      check: () => network.devices.Client1.gateway === '192.168.1.1',
      onSuccess: () => { network.devices.Client1.status = 'online'; }
    },
    2: {
      problem: 'Client2 cannot reach other devices',
      device: 'Client2', field: 'mask', correct: '255.255.255.0',
      check: () => network.devices.Client2.mask === '255.255.255.0',
      onSuccess: () => { network.devices.Client2.status = 'online'; }
    },
    3: {
      problem: 'Client3 is unreachable',
      device: 'Client3', field: 'ip', correct: '192.168.1.30',
      check: () => network.devices.Client3.ip === '192.168.1.30',
      onSuccess: () => { network.devices.Client3.status = 'online'; }
    },
    4: {
      problem: 'Server is offline',
      device: 'Server',
      check: () => network.devices.Server.status === 'online',
      onSuccess: () => {}
    },
    5: {
      problem: 'Two devices share the same IP',
      device: 'Client1', altDevice: 'Client2', field: 'ip',
      correct: '192.168.1.10', altCorrect: '192.168.1.20',
      check: () => {
        const c1 = network.devices.Client1;
        const c2 = network.devices.Client2;
        return c1.ip !== c2.ip && (c1.ip === '192.168.1.10' || c2.ip === '192.168.1.20');
      },
      onSuccess: () => {
        network.devices.Client1.status = 'online';
        network.devices.Client2.status = 'online';
      }
    },
    6: {
      problem: 'Router is not responding',
      device: 'Router',
      check: () => network.devices.Router.status === 'online',
      onSuccess: () => {}
    },
    7: {
      problem: 'Traffic cannot reach Server',
      device: 'Router',
      check: () => network.devices.Router.route === '192.168.1.100',
      onSuccess: () => { delete linkStates['Router-Server']; }
    },
    8: {
      problem: 'Suspicious device detected',
      device: 'Unknown',
      check: () => !!(network.devices.Unknown && network.devices.Unknown.blocked === true),
      onSuccess: () => {}
    }
  };

  const IP_RE = /^(\d{1,3}\.){3}\d{1,3}$/;

  /* ---------------------------------------------------------
     DOM
  --------------------------------------------------------- */

  const outputEl = document.getElementById('output');
  const inputForm = document.getElementById('inputForm');
  const inputEl = document.getElementById('cmdInput');

  const svg = document.getElementById('networkSvg');
  const viewport = document.getElementById('viewport');
  const linksLayer = document.getElementById('links_layer');
  const nodesLayer = document.getElementById('nodes_layer');

  const selectedTitle = document.getElementById('selectedTitle');
  const selectedDot = document.getElementById('selectedDot');
  const fieldIp = document.getElementById('fieldIp');
  const fieldMask = document.getElementById('fieldMask');
  const fieldGateway = document.getElementById('fieldGateway');

  const problemText = document.getElementById('problemText');
  const levelText = document.getElementById('levelText');
  const nextBtn = document.getElementById('nextBtn');

  const zoomInBtn = document.getElementById('zoomIn');
  const zoomOutBtn = document.getElementById('zoomOut');
  const zoomResetBtn = document.getElementById('zoomReset');

  /* ---------------------------------------------------------
     Terminal
  --------------------------------------------------------- */

  function printLine(text, cls) {
    const line = document.createElement('div');
    line.className = 'term_line ' + (cls || 'term_system');
    line.textContent = text;
    outputEl.appendChild(line);
    outputEl.scrollTop = outputEl.scrollHeight;
    return line;
  }

  function printHTML(html, cls) {
    const line = document.createElement('div');
    line.className = 'term_line ' + (cls || 'term_system');
    line.innerHTML = html;
    outputEl.appendChild(line);
    outputEl.scrollTop = outputEl.scrollHeight;
  }

  function printCommand(cmd) {
    printLine('> ' + cmd, 'term_command');
  }

  function isLevelLocked() {
    if (network.levelComplete) {
      printLine('Level already solved. Press Next to continue.', 'term_error');
      return true;
    }
    return false;
  }

  const inputPhrases = [
    'Waiting for input...',
    'Type "help" to see commands',
    'Enter a command...',
    'Type something...'
];

  let lastPhraseIndex = -1;

  function randomPhrase() {
      let i;
      do {
          i = Math.floor(Math.random() * inputPhrases.length);
      } while (i === lastPhraseIndex && inputPhrases.length > 1);
      lastPhraseIndex = i;
      return inputPhrases[i];
  }

  function setRandomPlaceholder() {
      inputEl.placeholder = randomPhrase();
  }

  /* ---------------------------------------------------------
     Problem detection
  --------------------------------------------------------- */

  function hasDuplicateIp(name) {
    const d = network.devices[name];
    if (!d) return false;
    return Object.keys(network.devices).some(n => n !== name && network.devices[n].ip === d.ip);
  }

  // Сравнивает поля устройства с эталоном (кроме x, y, type, status)
  function fieldsMatchBase(name) {
    const d = network.devices[name];
    const base = baseDevices[name];
    if (!base) return true;

    if (d.ip !== base.ip) return false;
    if (d.mask !== base.mask) return false;
    if (d.gateway !== base.gateway) return false;
    if ('route' in base && d.route !== base.route) return false;
    return true;
  }

  function isDeviceProblem(name) {
    const d = network.devices[name];
    if (!d) return false;

    // Unknown, уже заблокированный — это решение, а не проблема
    if (d.unknown && d.blocked) return false;

    if (d.blocked) return true;
    if (d.unknown) return true;
    if (d.status === 'error' || d.status === 'offline') return true;
    if (hasDuplicateIp(name)) return true;

    // Любое поле не как в эталоне
    if (!fieldsMatchBase(name)) return true;

    return false;
  }

  function isNetworkHealthy() {
    const devices = network.devices;

    // Дубликаты IP
    const byIp = {};
    Object.keys(devices).forEach((name) => {
      const ip = devices[name].ip;
      if (!byIp[ip]) byIp[ip] = [];
      byIp[ip].push(name);
    });
    for (const ip in byIp) {
      if (byIp[ip].length > 1) {
        return { ok: false, reason: `Duplicate IP ${ip} on ${byIp[ip].join(', ')}.` };
      }
    }

    // Заблокированные (кроме Unknown на 8 уровне)
    const allowedBlocked = network.level === 8 ? ['Unknown'] : [];
    for (const name in devices) {
      if (devices[name].blocked && !allowedBlocked.includes(name)) {
        return { ok: false, reason: `Device ${name} is blocked. Unblock it first.` };
      }
    }

    // Любое поле не как в эталоне
    for (const name in devices) {
      if (!baseDevices[name]) continue; // Unknown
      if (!fieldsMatchBase(name)) {
        return { ok: false, reason: `Device ${name} has invalid configuration.` };
      }
    }

    return { ok: true };
  }

  /* ---------------------------------------------------------
     Graph rendering
  --------------------------------------------------------- */

  function nodeIconSVG(type) {
    if (type === 'client') {
      return '<image href="public/images/client_Icon.svg" x="-61.25" y="-61.25" width="122.5" height="122.5"></image>';
    }
    if (type === 'router') {
      return '<image href="public/images/router_Icon.svg" x="-61.25" y="-61.25" width="122.5" height="122.5"></image>';
    }
    return '<image href="public/images/server_Icon.svg" x="-61.25" y="-61.25" width="122.5" height="122.5"></image>';
  }

  const SVG_NS = 'http://www.w3.org/2000/svg';

  function makeCircle(color) {
    const c = document.createElementNS(SVG_NS, 'circle');
    c.setAttribute('r', '4');
    c.style.fill = color;
    c.style.pointerEvents = 'none';
    return c;
  }

  function makeOutgoingPacket(x1, y1, x2, y2, color, cycleDur) {
    const dot = makeCircle(color);
    const motion = document.createElementNS(SVG_NS, 'animateMotion');
    motion.setAttribute('dur', cycleDur + 's');
    motion.setAttribute('repeatCount', 'indefinite');
    motion.setAttribute('path', `M${x1},${y1} L${x2},${y2}`);
    motion.setAttribute('keyPoints', '0; 1; 1');
    motion.setAttribute('keyTimes', '0; 0.5; 1');
    motion.setAttribute('calcMode', 'linear');
    dot.appendChild(motion);

    const opacity = document.createElementNS(SVG_NS, 'animate');
    opacity.setAttribute('attributeName', 'opacity');
    opacity.setAttribute('dur', cycleDur + 's');
    opacity.setAttribute('repeatCount', 'indefinite');
    opacity.setAttribute('values', '1; 1; 0; 0');
    opacity.setAttribute('keyTimes', '0; 0.5; 0.5; 1');
    dot.appendChild(opacity);
    return dot;
  }

  function makeReturnPacket(x1, y1, x2, y2, color, cycleDur) {
    const dot = makeCircle(color);
    const motion = document.createElementNS(SVG_NS, 'animateMotion');
    motion.setAttribute('dur', cycleDur + 's');
    motion.setAttribute('repeatCount', 'indefinite');
    motion.setAttribute('path', `M${x2},${y2} L${x1},${y1}`);
    motion.setAttribute('keyPoints', '0; 0; 1');
    motion.setAttribute('keyTimes', '0; 0.5; 1');
    motion.setAttribute('calcMode', 'linear');
    dot.appendChild(motion);

    const opacity = document.createElementNS(SVG_NS, 'animate');
    opacity.setAttribute('attributeName', 'opacity');
    opacity.setAttribute('dur', cycleDur + 's');
    opacity.setAttribute('repeatCount', 'indefinite');
    opacity.setAttribute('values', '0; 0; 1; 1');
    opacity.setAttribute('keyTimes', '0; 0.5; 0.5; 1');
    dot.appendChild(opacity);
    return dot;
  }

  function makeLostPacket(x1, y1, x2, y2, color, cycleDur) {
    const dot = makeCircle(color);
    const midX = (x1 + x2) / 2;
    const midY = (y1 + y2) / 2;

    const motion = document.createElementNS(SVG_NS, 'animateMotion');
    motion.setAttribute('dur', cycleDur + 's');
    motion.setAttribute('repeatCount', 'indefinite');
    motion.setAttribute('path', `M${x1},${y1} L${midX},${midY}`);
    dot.appendChild(motion);

    const opacity = document.createElementNS(SVG_NS, 'animate');
    opacity.setAttribute('attributeName', 'opacity');
    opacity.setAttribute('dur', cycleDur + 's');
    opacity.setAttribute('repeatCount', 'indefinite');
    opacity.setAttribute('values', '1; 1; 0; 0');
    opacity.setAttribute('keyTimes', '0; 0.5; 0.5; 1');
    dot.appendChild(opacity);
    return dot;
  }

  function makeOneWayPacket(x1, y1, x2, y2, color, cycleDur) {
    return makeOutgoingPacket(x1, y1, x2, y2, color, cycleDur);
  }

  function getLinkState(a, b, da, db) {
    const key = `${a}-${b}`;
    if (linkStates[key]) return linkStates[key];

    const aOffline = da.status === 'offline';
    const bOffline = db.status === 'offline';
    if (aOffline || bOffline) return 'offline';

    const aError = da.status === 'error';
    const bError = db.status === 'error';
    if (aError || bError) return 'broken';

    return 'ok';
  }

  const CYCLE_OK = 4;
  const CYCLE_ONEWAY = 3;
  const CYCLE_UNREACH = 3;

  function renderGraph() {
    linksLayer.innerHTML = '';
    nodesLayer.innerHTML = '';

    network.links.forEach(([a, b]) => {
      const da = network.devices[a];
      const db = network.devices[b];
      if (!da || !db) return;
      const state = getLinkState(a, b, da, db);

      const line = document.createElementNS(SVG_NS, 'line');
      line.setAttribute('x1', da.x);
      line.setAttribute('y1', da.y);
      line.setAttribute('x2', db.x);
      line.setAttribute('y2', db.y);

      let cls = 'link_line';
      if (state === 'broken')      cls += ' link_error';
      if (state === 'offline')     cls += ' link_offline';
      if (state === 'unreachable') cls += ' link_unreachable';
      line.setAttribute('class', cls);
      linksLayer.appendChild(line);

      if (state === 'ok') {
        linksLayer.appendChild(makeOutgoingPacket(da.x, da.y, db.x, db.y, 'var(--arrow_right)', CYCLE_OK));
        linksLayer.appendChild(makeReturnPacket(da.x, da.y, db.x, db.y, 'var(--arrow_right)', CYCLE_OK));
      } else if (state === 'no_reply') {
        linksLayer.appendChild(makeOneWayPacket(da.x, da.y, db.x, db.y, 'var(--arrow_up)', CYCLE_ONEWAY));
      } else if (state === 'unreachable') {
        linksLayer.appendChild(makeLostPacket(da.x, da.y, db.x, db.y, 'var(--arrow_up)', CYCLE_UNREACH));
      }
    });

    Object.keys(network.devices).forEach((name) => {
      const d = network.devices[name];
      const isSelected = network.selected === name;
      const isProblem = isDeviceProblem(name);

      let cls = 'node';
      if (isSelected) cls += ' selected';
      if (isProblem)  cls += ' problem';

      const g = document.createElementNS(SVG_NS, 'g');
      g.setAttribute('class', cls);
      g.setAttribute('transform', `translate(${d.x},${d.y})`);
      g.setAttribute('data_name', name);

      if (isSelected) {
        const tri = document.createElementNS(SVG_NS, 'path');
        tri.setAttribute('d', 'M-6,-55 L6,-55 L0,-45 Z');
        tri.setAttribute('class', 'select_indicator');
        tri.style.pointerEvents = 'none';
        g.appendChild(tri);
      }

      const circle = document.createElementNS(SVG_NS, 'circle');
      circle.setAttribute('r', '34');
      circle.setAttribute('class', 'node_circle');
      circle.style.pointerEvents = 'none';
      g.appendChild(circle);

      const iconWrap = document.createElementNS(SVG_NS, 'g');
      iconWrap.innerHTML = nodeIconSVG(d.type);
      iconWrap.style.pointerEvents = 'none';
      g.appendChild(iconWrap);

      const statusDot = document.createElementNS(SVG_NS, 'circle');
      statusDot.setAttribute('cx', '22');
      statusDot.setAttribute('cy', '22');
      statusDot.setAttribute('r', '6');
      statusDot.setAttribute('class', 'status_dot status_' + d.status);
      statusDot.style.pointerEvents = 'none';
      g.appendChild(statusDot);

      const hit = document.createElementNS(SVG_NS, 'circle');
      hit.setAttribute('r', '34');
      hit.setAttribute('fill', 'transparent');
      hit.style.pointerEvents = 'all';
      hit.style.cursor = 'pointer';
      hit.addEventListener('click', (e) => {
        e.stopPropagation();
        selectDevice(name);
      });
      g.appendChild(hit);

      nodesLayer.appendChild(g);
    });
  }

  /* ---------------------------------------------------------
     Panels
  --------------------------------------------------------- */

  function updateSelectedPanel() {
    if (!network.selected) {
      selectedTitle.textContent = 'Selected: —';
      selectedDot.className = 'status_dot_small';
      fieldIp.textContent = '';
      fieldMask.textContent = '';
      fieldGateway.textContent = '';
      fieldIp.className = 'field_value';
      fieldMask.className = 'field_value';
      fieldGateway.className = 'field_value';
      return;
    }

    const d = network.devices[network.selected];
    selectedTitle.textContent = 'Selected: ' + network.selected;
    selectedDot.className = 'status_dot_small ' + d.status;

    fieldIp.textContent = d.ip;
    fieldMask.textContent = d.mask;
    fieldGateway.textContent = d.gateway || '—';

    fieldIp.className = 'field_value';
    fieldMask.className = 'field_value';
    fieldGateway.className = 'field_value';

    // Подсветка любого неверного поля (в сравнении с эталоном)
    if (hasDuplicateIp(network.selected)) {
      fieldIp.className = 'field_value invalid';
    }
    const base = baseDevices[network.selected];
    if (base) {
      if (d.ip !== base.ip)           fieldIp.className = 'field_value invalid';
      if (d.mask !== base.mask)       fieldMask.className = 'field_value invalid';
      if (d.gateway !== base.gateway) fieldGateway.className = 'field_value invalid';
    }
  }

  function updateProblemPanel() {
    const lvl = levels[network.level];
    problemText.textContent = lvl ? lvl.problem : '';
    levelText.textContent = `Level: ${network.level}/${network.maxLevel}`;

    if (network.level >= network.maxLevel) {
      nextBtn.style.display = 'none';
    } else {
      nextBtn.style.display = '';
      nextBtn.disabled = !network.levelComplete;
    }
  }

  function selectDevice(name) {
    network.selected = name;
    renderGraph();
    updateSelectedPanel();
  }

  /* ---------------------------------------------------------
     Level logic
  --------------------------------------------------------- */

  function startLevel(n) {
    network.devices = JSON.parse(JSON.stringify(baseDevices));
    network.links = baseLinks.map(pair => pair.slice());
    Object.keys(linkStates).forEach((key) => delete linkStates[key]);
    network.selected = null;

    network.level = n;
    network.levelComplete = false;

    if (levelSetup[n]) levelSetup[n]();

    renderGraph();
    updateSelectedPanel();
    updateProblemPanel();
  }

  function checkLevel() {
    const lvl = levels[network.level];
    if (!lvl || !lvl.check || network.levelComplete) return;
    if (!lvl.check()) return;

    const health = isNetworkHealthy();
    if (!health.ok) {
      printLine('\u2717 ' + health.reason, 'term_error');
      return;
    }

    if (lvl.onSuccess) lvl.onSuccess();
    network.levelComplete = true;

    if (network.level >= network.maxLevel) {
      printLine('\u2714 All levels completed. Well done!', 'term_success');
    } else {
      printLine('\u2714 Problem resolved. You can proceed to the next level.', 'term_success');
    }

    renderGraph();
    updateSelectedPanel();
    updateProblemPanel();
  }

  nextBtn.addEventListener('click', () => {
    if (!network.levelComplete) return;
    if (network.level >= network.maxLevel) return;
    startLevel(network.level + 1);
  });

  /* ---------------------------------------------------------
     Terminal commands
  --------------------------------------------------------- */

  function cmdHelp() {
    const rows = [
      ['help', 'Show this list of commands'],
      ['clear', 'Clear the terminal output'],
      ['scan', 'Scan the network for devices'],
      ['select <name>', 'Select a device'],
      ['ipconfig', 'Show IP config of selected device'],
      ['show config', 'Show full config of selected device'],
      ['ping <ip|name>', 'Check reachability of a device'],
      ['tracert <ip|name>', 'Trace the route to a device'],
      ['set ip <addr>', 'Set IP address of selected device'],
      ['set mask <addr>', 'Set subnet mask of selected device'],
      ['set gateway <addr>', 'Set gateway of selected device'],
      ['reboot <name>', 'Reboot a device (sets status to online)'],
      ['block <ip|name>', 'Block a device by IP or name'],
      ['unblock <ip|name>', 'Unblock a device by IP or name'],
      ['route add <ip>', 'Add a route on the selected router']
    ];
    const width = Math.max(...rows.map(r => r[0].length)) + 3;
    rows.forEach(([cmd, desc]) => {
      printLine(cmd.padEnd(width, ' ') + desc, 'term_info');
    });
  }

  function cmdClear() { outputEl.innerHTML = ''; }

  function cmdScan() {
    printLine('Scanning network...', 'term_info');
    Object.keys(network.devices).forEach((name) => {
      const d = network.devices[name];
      const marker = d.status === 'online' ? '\u2713' : d.status === 'error' ? '\u2717' : '\u00b7';
      const cls = d.status === 'online' ? 'term_success' : d.status === 'error' ? 'term_error' : 'term_system';
      printLine(`  ${marker} ${name.padEnd(9, ' ')} ${d.ip}`, cls);
    });
  }

  function cmdSelect(args) {
    const name = args[0];
    if (!name) { printLine('Usage: select <name>', 'term_error'); return; }
    const match = Object.keys(network.devices).find(n => n.toLowerCase() === name.toLowerCase());
    if (!match) { printLine(`Device "${name}" not found.`, 'term_error'); return; }
    selectDevice(match);
    printLine(`Selected: ${match}`, 'term_success');
  }

  function requireSelected() {
    if (!network.selected) {
      printLine('No device selected. Use "select <name>" first.', 'term_error');
      return null;
    }
    return network.devices[network.selected];
  }

  function cmdIpconfig() {
    const d = requireSelected();
    if (!d) return;
    printLine(`IP:      ${d.ip}`, 'term_info');
    printLine(`Mask:    ${d.mask}`, 'term_info');
    printLine(`Gateway: ${d.gateway || '—'}`, 'term_info');
    printLine(`Status:  ${d.status}`, 'term_info');
  }

  function cmdShowConfig() {
    const d = requireSelected();
    if (!d) return;
    printLine(`Type:    ${d.type}`, 'term_info');
    printLine(`IP:      ${d.ip}`, 'term_info');
    printLine(`Mask:    ${d.mask}`, 'term_info');
    printLine(`Gateway: ${d.gateway || '—'}`, 'term_info');
    printLine(`Status:  ${d.status}`, 'term_info');
  }

  function resolveTarget(token) {
    if (!token) return null;
    const match = Object.keys(network.devices).find(n => n.toLowerCase() === token.toLowerCase());
    if (match) return network.devices[match];
    if (IP_RE.test(token)) {
      const byIp = Object.values(network.devices).find(d => d.ip === token);
      return byIp || { ip: token, status: 'offline', synthetic: true };
    }
    return null;
  }

  function cmdPing(args) {
    const target = resolveTarget(args[0]);
    if (!target) { printLine('Usage: ping <ip|name>', 'term_error'); return; }
    if (target.status === 'offline') { printLine('Request timed out.', 'term_error'); return; }
    const t = 1 + Math.floor(Math.random() * 8);
    printLine(`Reply from ${target.ip}: time=${t}ms TTL=64`, 'term_success');
  }

  function cmdTracert(args) {
    const name = args[0];
    const target = resolveTarget(name);
    if (!target) { printLine('Usage: tracert <ip|name>', 'term_error'); return; }
    printLine(`Tracing route to ${target.ip}:`, 'term_info');
    const targetName = Object.keys(network.devices).find(n => network.devices[n] === target);
    const hops = targetName === 'Server' ? ['Router', 'Server'] : ['Router', targetName || target.ip];
    hops.forEach((hop, i) => {
      const hopIp = network.devices[hop] ? network.devices[hop].ip : target.ip;
      const t = 1 + Math.floor(Math.random() * 5) + i * 2;
      printLine(`  ${i + 1}  ${hopIp}  ${t}ms`, 'term_info');
    });
  }

  function cmdSet(field, args) {
    if (isLevelLocked()) return;
    const d = requireSelected();
    if (!d) return;
    const value = args[0];
    if (!value) { printLine(`Usage: set ${field} <address>`, 'term_error'); return; }
    if (!IP_RE.test(value)) { printLine('Invalid IP address format.', 'term_error'); return; }
    d[field] = value;
    printLine(`${field} of ${network.selected} set to ${value}`, 'term_success');
    renderGraph();
    updateSelectedPanel();
    checkLevel();
  }

  function cmdReboot(args) {
    if (isLevelLocked()) return;
    const name = args[0];
    if (!name) { printLine('Usage: reboot <name>', 'term_error'); return; }
    const match = Object.keys(network.devices).find(n => n.toLowerCase() === name.toLowerCase());
    if (!match) { printLine(`Device "${name}" not found.`, 'term_error'); return; }
    network.devices[match].status = 'online';
    printLine(`${match} rebooted. Status: online`, 'term_success');
    renderGraph();
    updateSelectedPanel();
    checkLevel();
  }

  function findDevice(token) {
    if (!token) return null;
    return Object.keys(network.devices).find(n =>
      n.toLowerCase() === token.toLowerCase() ||
      network.devices[n].ip === token
    ) || null;
  }

  function cmdBlock(args) {
    if (isLevelLocked()) return;
    let target = null;
    if (args[0]) {
      target = findDevice(args[0]);
      if (!target) { printLine(`Device "${args[0]}" not found.`, 'term_error'); return; }
    } else if (network.selected) {
      target = network.selected;
    } else {
      printLine('Usage: block <ip|name> (or select a device first)', 'term_error');
      return;
    }
    network.devices[target].blocked = true;
    network.devices[target].status = 'offline';
    printLine(`${target} blocked.`, 'term_success');
    renderGraph();
    updateSelectedPanel();
    checkLevel();
  }

  function cmdUnblock(args) {
    if (isLevelLocked()) return;
    let target = null;
    if (args[0]) {
      target = findDevice(args[0]);
      if (!target) { printLine(`Device "${args[0]}" not found.`, 'term_error'); return; }
    } else if (network.selected) {
      target = network.selected;
    } else {
      printLine('Usage: unblock <ip|name> (or select a device first)', 'term_error');
      return;
    }
    const d = network.devices[target];
    delete d.blocked;
    if (d.status === 'offline') d.status = 'online';
    printLine(`${target} unblocked.`, 'term_success');
    renderGraph();
    updateSelectedPanel();
    checkLevel();
  }

  function cmdRouteAdd(args) {
    if (isLevelLocked()) return;
    if (network.selected !== 'Router') {
      printLine('Select Router first.', 'term_error');
      return;
    }
    const ip = args[0];
    if (!ip) { printLine('Usage: route add <ip>', 'term_error'); return; }
    if (!IP_RE.test(ip)) { printLine('Invalid IP address format.', 'term_error'); return; }
    network.devices.Router.route = ip;
    printLine(`Route added: ${ip}`, 'term_success');
    checkLevel();
  }

  function handleCommand(raw) {
    const trimmed = raw.trim();
    if (!trimmed) return;
    printCommand(trimmed);

    const parts = trimmed.split(/\s+/);
    const head = parts[0].toLowerCase();

    if (head === 'help') return cmdHelp();
    if (head === 'clear') return cmdClear();
    if (head === 'scan') return cmdScan();
    if (head === 'select') return cmdSelect(parts.slice(1));
    if (head === 'ipconfig') return cmdIpconfig();
    if (head === 'ping') return cmdPing(parts.slice(1));
    if (head === 'tracert') return cmdTracert(parts.slice(1));
    if (head === 'reboot') return cmdReboot(parts.slice(1));
    if (head === 'block') return cmdBlock(parts.slice(1));
    if (head === 'unblock') return cmdUnblock(parts.slice(1));

    if (head === 'show' && parts[1] && parts[1].toLowerCase() === 'config') {
      return cmdShowConfig();
    }
    if (head === 'route' && parts[1] && parts[1].toLowerCase() === 'add') {
      return cmdRouteAdd(parts.slice(2));
    }
    if (head === 'set' && parts[1]) {
      const field = parts[1].toLowerCase();
      if (field === 'ip' || field === 'mask' || field === 'gateway') {
        return cmdSet(field, parts.slice(2));
      }
    }

    printLine(`Unknown command: "${trimmed}". Type 'help'.`, 'term_error');
  }

  inputForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const val = inputEl.value;
    inputEl.value = '';
    handleCommand(val);
    setRandomPlaceholder();
});

  /* ---------------------------------------------------------
     Zoom & pan
  --------------------------------------------------------- */

  const view = { scale: 1, panX: 0, panY: 0 };
  const MIN_SCALE = 0.1;
  const MAX_SCALE = 5;

  function applyTransform() {
    viewport.setAttribute('transform', `translate(${view.panX},${view.panY}) scale(${view.scale})`);
  }

  function zoomAtPoint(newScale, screenX, screenY) {
    const clamped = Math.min(MAX_SCALE, Math.max(MIN_SCALE, newScale));
    const pt = svg.createSVGPoint();
    pt.x = screenX;
    pt.y = screenY;
    const cursor = pt.matrixTransform(svg.getScreenCTM().inverse());
    const k = clamped / view.scale;

    view.panX = cursor.x * (1 - k) + k * view.panX;
    view.panY = cursor.y * (1 - k) + k * view.panY;
    view.scale = clamped;
    applyTransform();
  }

  function setZoom(newScale) {
    const rect = svg.getBoundingClientRect();
    zoomAtPoint(newScale, rect.left + rect.width / 2, rect.top + rect.height / 2);
  }

  zoomInBtn.addEventListener('click', () => setZoom(view.scale + 0.1));
  zoomOutBtn.addEventListener('click', () => setZoom(view.scale - 0.1));
  zoomResetBtn.addEventListener('click', () => {
    view.scale = 1;
    view.panX = 0;
    view.panY = 0;
    applyTransform();
  });

  svg.addEventListener('wheel', (e) => {
    e.preventDefault();
    zoomAtPoint(view.scale * (e.deltaY < 0 ? 1.1 : 1 / 1.1), e.clientX, e.clientY);
  }, { passive: false });

  let isPanning = false;
  let lastX = 0;
  let lastY = 0;

  svg.addEventListener('mousedown', (e) => {
    isPanning = true;
    lastX = e.clientX;
    lastY = e.clientY;
    svg.classList.add('panning');
  });

  window.addEventListener('mousemove', (e) => {
    if (!isPanning) return;
    const rect = svg.getBoundingClientRect();
    const factor = 1000 / rect.width;
    const dx = (e.clientX - lastX) * factor;
    const dy = (e.clientY - lastY) * factor;
    view.panX += dx;
    view.panY += dy;
    lastX = e.clientX;
    lastY = e.clientY;
    applyTransform();
  });

  window.addEventListener('mouseup', () => {
    isPanning = false;
    svg.classList.remove('panning');
  });

  document.getElementById('helpLink').addEventListener('click', (e) => {
    e.preventDefault();
  });

  /* ---------------------------------------------------------
     Boot
  --------------------------------------------------------- */

  function boot() {
    setRandomPlaceholder();
    renderGraph();
    updateSelectedPanel();
    problemText.textContent = '';
    levelText.textContent = `Level: ${network.level}/${network.maxLevel}`;
    nextBtn.disabled = true;

    printHTML(`Type '<span class="term_highlight">help</span>' for more information.`, 'term_system');

    setTimeout(() => {
      startLevel(1);
    }, 1500);
  }

  boot();
})();