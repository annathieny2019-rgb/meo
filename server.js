'use strict';

/* ==================== MÁY CHỦ GAME MÈO ĂN MỒI ====================
   Cách chạy (cần Node.js):
     npm install    (lần đầu)
     npm start
   Mở trình duyệt: http://localhost:3000
   ================================================================ */
const http = require('http');
const fs = require('fs');
const path = require('path');
const { WebSocketServer } = require('ws');

const PORT = process.env.PORT || 3000;
const TICK_MS = 1000 / 30;      // 30 khung hình/giây
const FIELD_W = 1000;           // kích thước sân (hệ tọa độ chung)
const FIELD_H = 600;
const ROUND_TIME = 45;          // giây mỗi vòng
const MATCH_WINS = 2;           // thắng đủ số vòng thì vô địch
const ROUND_END_PAUSE = 6;      // giây nghỉ giữa các vòng
const MATCH_END_PAUSE = 8;      // giây rồi quay lại phòng chờ
const MAX_PLAYERS = 4;

const FOOD_EMOJIS = ['🐟', '🍣', '🍤', '🧀', '🍖', '🍗', '🐁', '🥫'];
const SPECIAL_EMOJIS = ['🐠', '⭐', '✨'];
const COLORS = ['#ff6b35', '#4d96ff', '#6bcb77', '#c084fc'];
const SPOTS = [[0.25, 0.3], [0.75, 0.3], [0.25, 0.7], [0.75, 0.7]];

function reqFor(level) { return 5 + (level - 1) * 3; }
function spawnIntervalFor(n) { return Math.max(0.5, 1.5 - n * 0.12); }
function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }

/* ---------- Máy chủ tĩnh (phục vụ index.html) ---------- */
const server = http.createServer((req, res) => {
  const url = decodeURIComponent((req.url || '/').split('?')[0]);
  // Để client nhận biết đang chạy qua máy chủ → tự mở màn hình nhập mã phòng
  if (url === '/api/online') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end('{"online":true}');
    return;
  }
  const file = path.normalize(path.join(__dirname, url === '/' ? 'index.html' : url));
  if (!file.startsWith(__dirname)) { res.writeHead(403); res.end(); return; }
  fs.readFile(file, (err, data) => {
    if (err) { res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }); res.end('Không tìm thấy'); return; }
    const types = {
      '.html': 'text/html; charset=utf-8',
      '.js': 'text/javascript; charset=utf-8',
      '.css': 'text/css; charset=utf-8',
      '.png': 'image/png',
      '.svg': 'image/svg+xml',
      '.ico': 'image/x-icon',
      '.json': 'application/json',
    };
    res.writeHead(200, { 'Content-Type': types[path.extname(file)] || 'application/octet-stream' });
    res.end(data);
  });
});

const wss = new WebSocketServer({ server });
const rooms = new Map(); // code -> room

function genRoomCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code;
  do {
    code = '';
    for (let i = 0; i < 4; i++) code += chars[Math.floor(Math.random() * chars.length)];
  } while (rooms.has(code));
  return code;
}

function newRoom() {
  return {
    code: null,
    players: [],            // { ws, name, slot, dir, x, y, speed, size, level, progress, roundScore, matchScore }
    phase: 'lobby',         // lobby | countdown | playing | roundEnd | matchEnd
    timer: 0,
    round: 0,
    spawnTimer: 1,
    foods: [],
    fx: [],
    winnerSlot: -1,
    championSlot: -1,
  };
}

function send(ws, msg) {
  if (ws.readyState === 1) ws.send(JSON.stringify(msg));
}
function sendAll(room, msg) {
  for (const p of room.players) send(p.ws, msg);
}

function broadcastLobby(room) {
  sendAll(room, {
    type: 'lobby',
    room: room.code,
    players: room.players.map(p => ({ slot: p.slot, name: p.name })),
  });
}

/* ---------- Bắt đầu vòng ---------- */
function beginRound(room) {
  room.phase = 'countdown';
  room.timer = 3;
  room.round++;
  room.foods = [];
  room.fx = [];
  room.winnerSlot = -1;
  room.championSlot = -1;
  for (const p of room.players) {
    p.level = 1;
    p.progress = 0;
    p.roundScore = 0;
    p.speed = 250;
    p.size = 44;
    p.dir = { x: 0, y: 0 };
    p.x = FIELD_W * SPOTS[p.slot][0];
    p.y = FIELD_H * SPOTS[p.slot][1];
  }
}

function spawnFood(room) {
  const special = Math.random() < 0.12;
  let x, y, ok = false;
  for (let i = 0; i < 8 && !ok; i++) {
    const m = 60;
    x = m + Math.random() * (FIELD_W - m * 2);
    y = m + Math.random() * (FIELD_H - m * 2);
    ok = true;
    for (const p of room.players) {
      if (Math.hypot(x - p.x, y - p.y) < 130) { ok = false; break; }
    }
  }
  if (!ok) return;
  const list = special ? SPECIAL_EMOJIS : FOOD_EMOJIS;
  room.foods.push({
    x, y,
    emoji: list[Math.floor(Math.random() * list.length)],
    size: special ? 34 : 28 + Math.random() * 10,
    value: special ? 3 : 1,
    life: special ? 6 : 11,
    t: 0,
    special,
  });
  const maxFood = 10 + room.players.length * 3;
  if (room.foods.length > maxFood) room.foods.splice(0, room.foods.length - maxFood);
}

function endRound(room) {
  let best = -1, winner = null, draw = false;
  for (const p of room.players) {
    if (p.roundScore > best) { best = p.roundScore; winner = p; draw = false; }
    else if (p.roundScore === best && p.roundScore > 0) draw = true;
  }
  if (!draw && winner) winner.matchScore++;
  const champ = room.players.find(p => p.matchScore >= MATCH_WINS);
  if (champ) {
    room.phase = 'matchEnd';
    room.timer = MATCH_END_PAUSE;
    room.championSlot = champ.slot;
  } else {
    room.phase = 'roundEnd';
    room.timer = ROUND_END_PAUSE;
    room.winnerSlot = winner ? winner.slot : -1;
  }
  room.fx.push({ type: 'roundEnd', winnerSlot: room.winnerSlot, championSlot: room.championSlot });
}

/* ---------- Mô phỏng trò chơi ---------- */
function simulate(room, dt) {
  if (room.phase === 'countdown') {
    room.timer -= dt;
    if (room.timer <= 0) {
      room.phase = 'playing';
      room.timer = ROUND_TIME;
    }
    return;
  }
  if (room.phase !== 'playing') return;

  room.timer -= dt;

  room.spawnTimer -= dt;
  if (room.spawnTimer <= 0) {
    spawnFood(room);
    room.spawnTimer = spawnIntervalFor(room.players.length);
  }

  for (const p of room.players) {
    if (p.dir.x || p.dir.y) {
      const len = Math.hypot(p.dir.x, p.dir.y);
      p.x += (p.dir.x / len) * p.speed * dt;
      p.y += (p.dir.y / len) * p.speed * dt;
    }
    p.x = clamp(p.x, p.size / 2, FIELD_W - p.size / 2);
    p.y = clamp(p.y, p.size / 2, FIELD_H - p.size / 2);
  }

  for (let i = room.foods.length - 1; i >= 0; i--) {
    const f = room.foods[i];
    f.t += dt;
    if (f.t >= f.life) { room.foods.splice(i, 1); continue; }
    for (const p of room.players) {
      const d = Math.hypot(f.x - p.x, f.y - p.y);
      if (d < ((p.size + f.size) / 2) * 0.7) {
        p.roundScore += f.value;
        p.progress += f.value;
        room.fx.push({ type: 'eat', x: f.x, y: f.y, color: COLORS[p.slot], value: f.value, special: f.special, slot: p.slot });
        room.foods.splice(i, 1);
        while (p.progress >= reqFor(p.level)) {
          p.progress -= reqFor(p.level);
          p.level++;
          p.speed = Math.min(420, p.speed + 10);
          p.size = Math.min(62, p.size + 2);
          room.fx.push({ type: 'level', x: p.x, y: p.y, color: COLORS[p.slot], slot: p.slot, name: p.name, level: p.level });
        }
        break;
      }
    }
  }

  if (room.timer <= 0) endRound(room);
}

function sendState(room) {
  const fx = room.fx;
  room.fx = [];
  sendAll(room, {
    type: 'state',
    phase: room.phase,
    timer: Math.max(0, room.timer),
    round: room.round,
    winnerSlot: room.winnerSlot,
    championSlot: room.championSlot,
    foods: room.foods.map(f => ({ x: f.x, y: f.y, e: f.emoji, size: f.size, special: !!f.special, t: f.t, life: f.life })),
    players: room.players.map(p => ({
      slot: p.slot, name: p.name, x: p.x, y: p.y, size: p.size,
      level: p.level, progress: p.progress, roundScore: p.roundScore, matchScore: p.matchScore,
    })),
    fx,
  });
}

/* ---------- Vòng lặp trò chơi ---------- */
setInterval(() => {
  for (const room of rooms.values()) {
    if (room.phase === 'roundEnd' || room.phase === 'matchEnd') {
      room.timer -= TICK_MS / 1000;
      if (room.timer <= 0) {
        if (room.phase === 'roundEnd') {
          beginRound(room);
        } else {
          room.phase = 'lobby';
          room.round = 0;
          broadcastLobby(room);
          continue; // phòng chờ không cần gửi state
        }
      }
    }
    if (room.phase === 'countdown' || room.phase === 'playing') {
      simulate(room, TICK_MS / 1000);
    }
    sendState(room);
  }
}, TICK_MS);

/* ---------- Xử lý tin nhắn từ client ---------- */
function handleMsg(ws, msg) {
  if (msg.type === 'create') {
    const name = String(msg.name || '').trim().slice(0, 14) || 'Mèo';
    if (ws.room) { send(ws, { type: 'error', message: 'Bạn đã ở trong một phòng rồi.' }); return; }
    const room = newRoom();
    room.code = genRoomCode();
    rooms.set(room.code, room);
    const player = { ws, name, slot: 0, dir: { x: 0, y: 0 } };
    room.players.push(player);
    ws.room = room;
    ws.slot = 0;
    send(ws, { type: 'joined', slot: 0, room: room.code });
    broadcastLobby(room);
  } else if (msg.type === 'join') {
    const code = String(msg.room || '').trim().toUpperCase();
    const name = String(msg.name || '').trim().slice(0, 14) || 'Mèo';
    const room = rooms.get(code);
    if (!room) { send(ws, { type: 'error', message: 'Không tìm thấy phòng ' + (code || '') + '.' }); return; }
    if (ws.room) { send(ws, { type: 'error', message: 'Bạn đã ở trong một phòng rồi.' }); return; }
    if (room.phase !== 'lobby') { send(ws, { type: 'error', message: 'Phòng đã bắt đầu trận đấu rồi.' }); return; }
    if (room.players.length >= MAX_PLAYERS) { send(ws, { type: 'error', message: 'Phòng đã đầy (' + MAX_PLAYERS + ' người).' }); return; }
    const slot = room.players.length;
    const player = { ws, name, slot, dir: { x: 0, y: 0 } };
    room.players.push(player);
    ws.room = room;
    ws.slot = slot;
    send(ws, { type: 'joined', slot, room: room.code });
    broadcastLobby(room);
  } else if (msg.type === 'start') {
    const room = ws.room;
    if (!room) return;
    if (room.phase !== 'lobby') { send(ws, { type: 'error', message: 'Trận đấu đã bắt đầu.' }); return; }
    if (ws.slot !== 0) { send(ws, { type: 'error', message: 'Chỉ chủ phòng được bắt đầu.' }); return; }
    if (room.players.length < 2) { send(ws, { type: 'error', message: 'Cần ít nhất 2 người chơi.' }); return; }
    beginRound(room);
  } else if (msg.type === 'input') {
    const room = ws.room;
    if (!room) return;
    const p = room.players.find(pl => pl.ws === ws);
    if (!p) return;
    const dx = msg.dir && msg.dir.x ? Math.max(-1, Math.min(1, msg.dir.x)) : 0;
    const dy = msg.dir && msg.dir.y ? Math.max(-1, Math.min(1, msg.dir.y)) : 0;
    p.dir = { x: dx, y: dy };
  }
}

wss.on('connection', (ws) => {
  ws.isAlive = true;
  ws.on('pong', () => { ws.isAlive = true; });
  ws.on('message', (raw) => {
    let msg;
    try { msg = JSON.parse(raw); } catch { return; }
    handleMsg(ws, msg);
  });
  ws.on('close', () => {
    const room = ws.room;
    if (!room) return;
    room.players = room.players.filter(p => p.ws !== ws);
    room.players.forEach((p, i) => { p.slot = i; });
    if (room.players.length === 0) {
      rooms.delete(room.code);
      return;
    }
    if (room.phase !== 'lobby' && room.players.length === 1) {
      endRound(room); // chỉ còn 1 người thì kết thúc vòng luôn
    }
    broadcastLobby(room);
  });
});

// Ping để phát hiện kết nối chết
setInterval(() => {
  for (const ws of wss.clients) {
    if (!ws.isAlive) { ws.terminate(); continue; }
    ws.isAlive = false;
    ws.ping();
  }
}, 30000);

server.listen(PORT, () => {
  console.log('🐱 Mèo Ăn Mồi – server online: http://localhost:' + PORT);
});
