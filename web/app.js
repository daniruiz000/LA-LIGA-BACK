const $ = (id) => document.getElementById(id);
const clubs = ["Real Madrid CF", "FC Barcelona", "Cádiz CF", "Real Betis", "Sevilla FC", "Valencia CF", "Real Sociedad", "Atlético de Madrid", "Girona FC", "Getafe CF"];
const colors = ["#574aae", "#922048", "#b68c00", "#008953", "#d53342", "#ed7100", "#227bcc", "#c72b45", "#db3845", "#1550ac"];
const escapeText = (s) => String(s).replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
function read(key, fallback) {
  try {
    return JSON.parse(localStorage.getItem(key)) ?? fallback;
  } catch {
    return fallback;
  }
}
function save(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    $("notice").textContent = "No se pueden guardar cambios en este navegador.";
  }
}
function season() {
  const ring = [...clubs],
    games = [];
  for (let r = 1; r <= 9; r++) {
    for (let i = 0; i < 5; i++) {
      const pair = [ring[i], ring[9 - i]];
      if (r % 2) pair.reverse();
      games.push({ r, a: pair[0], b: pair[1], x: r <= 6 ? (r * i + 2 * i + r) % 5 : null, y: r <= 6 ? (r * 3 + i * 7) % 4 : null });
    }
    ring.splice(1, 0, ring.pop());
  }
  return games.concat(games.map(({ r, a, b }) => ({ r: r + 9, a: b, b: a, x: null, y: null })));
}
let games = read("liga-v1", null) || season(),
  favorite = read("club", null),
  live = false,
  filter = "",
  round,
  editing;
function standings() {
  const teams = new Map();
  for (const { a, b, x, y } of games) {
    for (const name of [a, b]) if (!teams.has(name)) teams.set(name, { name, w: 0, d: 0, l: 0, g: 0, c: 0, form: [] });
    if (x === null) continue;
    for (const [name, f, t] of [
      [a, x, y],
      [b, y, x],
    ]) {
      const team = teams.get(name),
        result = f > t ? "w" : f < t ? "l" : "d";
      team[result]++;
      team.g += f;
      team.c += t;
      team.form.push(result);
    }
  }
  return [...teams.values()].map((t) => ({ ...t, pts: t.w * 3 + t.d, p: t.w + t.d + t.l, diff: t.g - t.c })).sort((a, b) => b.pts - a.pts || b.diff - a.diff || b.g - a.g || a.name.localeCompare(b.name, "es"));
}
function badge(name) {
  const i = clubs.indexOf(name);
  return (
    '<span class="badge" style="background:' +
    colors[Math.max(0, i)] +
    '">' +
    escapeText(
      name
        .replace(/^Real |^FC /, "")
        .slice(0, 2)
        .toUpperCase(),
    ) +
    "</span>"
  );
}
function form(t) {
  return (
    '<span class="form">' +
    t.form
      .slice(-5)
      .map((k) => '<b class="' + k + '">' + { w: "G", d: "E", l: "P" }[k] + "</b>")
      .join("") +
    "</span>"
  );
}
function render() {
  const page = location.hash.slice(1),
    table = standings(),
    played = games.filter((m) => m.x !== null);
  const rounds = [...new Set(games.map((m) => m.r))];
  round ??= played.at(-1)?.r ?? rounds[0];
  const matches = page === "partidos",
    cards = page === "clubes";
  $("title").textContent = matches ? "Partidos" : cards ? "Clubes" : "Clasificación";
  document.querySelectorAll("nav a").forEach((el) => el.classList.toggle("active", el.textContent === $("title").textContent));
  $("summary").textContent = table.length + " clubes   ·   " + played.length + " de " + games.length + " partidos   ·   " + played.reduce((s, m) => s + m.x + m.y, 0) + " goles";
  $("source").textContent = live ? "LIGA DEL SERVIDOR" : "SIMULADOR LOCAL";
  const club = (t, i) => `<button data-team="${i}" class="team">${badge(t.name)}${escapeText(t.name)}</button>`;
  const star = (t, i) => `<button data-star="${i}" aria-label="Favorito: ${escapeText(t.name).replaceAll('"', "&quot;")}" aria-pressed="${favorite === t.name}" class="star">${favorite === t.name ? "★" : "☆"}</button>`;
  if (page === "goles") return leaderboard();
  let html = "";
  if (cards) html = '<div class="grid">' + table.map((t, i) => `<article>${star(t, i)}${club(t, i)}<p>${i + 1}º · ${t.pts} puntos · ${t.g} goles</p>${form(t)}${live ? roster(t.name) : ""}</article>`).join("") + "</div>";
  else {
    if (!matches) html = `<article><h2>Tabla general</h2><table><thead><tr><th>#</th><th>Equipo</th><th>PJ</th><th>G</th><th>E</th><th>P</th><th>DG</th><th>Pts</th><th>Últimos 5</th></tr></thead><tbody>${table.map((t, i) => `<tr class="${favorite === t.name ? "fav" : ""}"><td>${i + 1}</td><td>${star(t, i)}${club(t, i)}</td><td>${t.p}</td><td>${t.w}</td><td>${t.d}</td><td>${t.l}</td><td>${t.diff > 0 ? "+" : ""}${t.diff}</td><td><strong>${t.pts}</strong></td><td>${form(t)}</td></tr>`).join("")}</tbody></table><aside>DG · Diferencia de goles</aside></article>`;
    html += '<article><h2>Calendario</h2><div class="controls"><select id="round" aria-label="Jornada">' + [0, ...rounds].map((r) => `<option value="${r}" ${r === round ? "selected" : ""}>${r ? "Jornada " + r : "Todas las jornadas"}</option>`).join("") + "</select>";
    html += '<select id="filter" aria-label="Equipo"><option value="">Todos los clubes</option>' + table.map((t, i) => `<option value="${i}" ${filter === t.name ? "selected" : ""}>${escapeText(t.name)}</option>`).join("") + "</select></div>";
    const list = games.filter((m) => (!round || m.r === round) && (!filter || [m.a, m.b].includes(filter)));
    let last;
    for (const m of list) {
      if (!round && last !== m.r) html += "<aside>Jornada " + m.r + "</aside>";
      last = m.r;
      const result = m.x === null ? "– : –" : m.x + " : " + m.y;
      html += `<div class="match"><span>${escapeText(m.a)}</span>${live ? '<button data-game="' + games.indexOf(m) + '">' + result + "</button>" : '<button title="Editar resultado" data-edit="' + games.indexOf(m) + '">' + result + "</button>"}<span>${escapeText(m.b)}</span></div>`;
    }
    if (!list.length) html += "<aside>Sin partidos con este filtro</aside>";
    if (!live) html += '<aside>Pulsa un marcador para editarlo. Los cambios se guardan en este navegador.</aside><div class="controls"><button class="primary" id="simulate">Simular siguiente jornada</button><button id="reset">Reiniciar</button></div>';
    html += "</article>";
  }
  $("content").className = matches || cards ? "" : "columns";
  $("content").innerHTML = html;
  $("content").onclick = (e) => {
    const btn = e.target.closest("button");
    if (!btn) return;
    if (btn.dataset.game != null) return showGame(games[btn.dataset.game]);
    const { star, team, edit } = btn.dataset;
    if (star != null) {
      favorite = favorite === table[star].name ? null : table[star].name;
      save("club", favorite);
    }
    if (team != null) {
      filter = table[team].name;
      round = 0;
      location.hash = "partidos";
    }
    if (!live && edit != null) {
      editing = games[edit];
      $("inputs").innerHTML = ["a", "b"].map((key, i) => `<label>${escapeText(editing[key])}<input type="number" min="0" max="99" required value="${editing[i ? "y" : "x"] ?? 0}"></label>`).join("");
      $("editor").showModal();
      return;
    }
    if (btn.id === "simulate") {
      round = games.find((m) => m.x === null).r;
      filter = "";
      for (const m of games)
        if (m.r === round && m.x === null) {
          m.x = Math.floor(Math.random() * 5);
          m.y = Math.floor(Math.random() * 4);
        }
      save("liga-v1", games);
    }
    if (btn.id === "reset" && confirm("¿Restaurar la temporada de ejemplo y borrar tus resultados locales?")) {
      games = season();
      round = 6;
      filter = "";
      save("liga-v1", games);
    }
    render();
  };
  if ($("round")) {
    $("round").onchange = (e) => {
      round = Number(e.target.value);
      render();
    };
    $("filter").onchange = (e) => {
      filter = table[e.target.value]?.name || "";
      render();
    };
    if ($("simulate")) $("simulate").disabled = played.length === games.length;
  }
}
$("cancel").onclick = () => $("editor").close();
$("score").onsubmit = (e) => {
  e.preventDefault();
  if (!live && games.includes(editing)) {
    const [x, y] = Array.from($("inputs").querySelectorAll("input"), (el) => el.valueAsNumber);
    Object.assign(editing, { x, y });
    save("liga-v1", games);
    render();
  }
  $("editor").close();
};
async function refresh() {
  $("sync").disabled = true;
  $("notice").textContent = "Consultando el servidor…";
  try {
    const data = await api("/league?season=" + encodeURIComponent(selected));
    const next = data.games.map((m, index) => ({
      ...m,
      index,
      local: m.a,
      visitor: m.b,
      a: data.teams.find((t) => t.id === m.a)?.name || "Club retirado",
      b: data.teams.find((t) => t.id === m.b)?.name || "Club retirado",
      x: m.played ? m.home.length : null,
      y: m.played ? m.away.length : null,
    }));
    league = data;
    setupTools();
    $("editor").close();
    games = next.sort((a, b) => a.r - b.r);
    live = true;
    round = undefined;
    filter = "";
    $("notice").textContent = (league.closed ? "Temporada de consulta" : "Temporada abierta") + " · Pulsa un marcador para ver el partido";
  } catch {
    $("notice").textContent = live ? "No se pudo actualizar. Se conservan los últimos datos." : "Liga sin conexión · Temporada de ejemplo con resultados simulados.";
  }
  $("sync").disabled = false;
  render();
}
initAccount();
window.onhashchange = render;
$("sync").onclick = refresh;
render();
refresh();
