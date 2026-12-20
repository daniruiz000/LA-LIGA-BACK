let league, me;
const selected = new URLSearchParams(location.search).get("season") || "original";
const admin = () => me?.rol === "ADMIN";
const attr = (s) => escapeText(s).replaceAll('"', "&quot;");
const role = (r) => ({ PLAYER: "Jugador", MANAGER: "Entrenador", ADMIN: "Administrador" })[r];
async function api(url, body, method = body ? "POST" : "GET") {
  const headers = { "Content-Type": "application/json" };
  if (sessionStorage.token) headers.Authorization = "Bearer " + sessionStorage.token;
  const res = await fetch(url, { headers, method, body: JSON.stringify(body), signal: AbortSignal.timeout(20000) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Error(data.error || data.message || "No se pudo completar la operación");
  return data;
}
function setupTools() {
  $("account").textContent = me ? "Mi cuenta" : "Acceder";
  const manager = me?.rol === "MANAGER" && me.team;
  $("manage").hidden = (!admin() && !manager) || !league;
  $("manage").textContent = manager ? "Mi plantilla" : "Administrar";
  if (!league) return;
  $("seasons").hidden = false;
  $("seasons").innerHTML = '<option value="original">Liga original</option>' + league.seasons.map((s) => `<option value="${s._id}">${escapeText(s.name)} · ${s.closed ? "Cerrada" : "Abierta"}</option>`).join("");
  $("seasons").value = selected;
  $("seasons").onchange = (e) => (location.search = "?season=" + e.target.value);
}
function panel(title, body, submit, action) {
  const host = $("panel");
  host.innerHTML = `<button class="close" aria-label="Cerrar">×</button><h2>${escapeText(title)}</h2><form>${body}<p role="alert"></p>${submit ? '<button class="primary">' + submit + "</button>" : ""}</form>`;
  host.querySelector(".close").onclick = () => host.close();
  host.querySelector("form").onsubmit = async (e) => {
    e.preventDefault();
    if (!action) return;
    const btn = e.submitter;
    if (btn) btn.disabled = true;
    try {
      await action(Object.fromEntries(new FormData(e.target)));
    } catch (err) {
      host.querySelector("[role=alert]").textContent = err.message;
    } finally {
      if (btn) btn.disabled = false;
    }
  };
  if (!host.open) host.showModal();
  host.scrollTop = 0;
}
function field(name, title, value = "", type = "text", extra = "") {
  return `<label>${title}<input required type="${type}" name="${name}" value="${attr(value)}" ${extra}></label>`;
}
function names(user) {
  return field("firstName", "Nombre", user?.firstName, "text", 'minlength="3" maxlength="22"') + field("lastName", "Apellidos", user?.lastName, "text", 'minlength="3" maxlength="22"');
}
function login(register = false) {
  panel(register ? "Crear cuenta" : "Acceder", (register ? names() : "") + field("email", "Correo", "", "email") + field("password", "Contraseña", "", "password", 'minlength="8"') + `<button type="button" id="toggle">${register ? "Ya tengo cuenta" : "Registrarme como jugador"}</button>`, register ? "Crear cuenta" : "Entrar", async (data) => {
    if (register) await api("/user/", data);
    sessionStorage.token = (await api("/user/login", { email: data.email, password: data.password })).token;
    await loadProfile();
    account();
  });
  $("toggle").onclick = () => login(!register);
}
async function loadProfile() {
  me = (await api("/user/myuser")).user;
  setupTools();
}
function account() {
  if (!me) return login();
  panel("Mi cuenta", `<p>${escapeText(me.email)}</p><p>${role(me.rol)} · ${escapeText(me.team?.name || "Sin club")}</p>${names(me)}<button id="leave" type="button">Cerrar sesión</button>`, "Guardar perfil", async (data) => {
    await api("/user/" + me._id, data, "PUT");
    await loadProfile();
    $("panel").close();
    await refresh();
  });
  $("leave").onclick = () => {
    sessionStorage.removeItem("token");
    location.reload();
  };
}
async function initAccount() {
  $("account").onclick = account;
  $("manage").onclick = management;
  if (sessionStorage.token) {
    try {
      await loadProfile();
    } catch {
      sessionStorage.removeItem("token");
    }
  }
}
async function squad() {
  try {
    const players = await api("/league/squad");
    const section = (assigned) =>
      players
        .filter((p) => Boolean(p.team) === assigned)
        .map((p) => '<button type="button" class="user" data-id="' + p._id + '">' + escapeText(p.firstName + " " + p.lastName) + "<small>" + (assigned ? "Dar de baja del club" : "Incorporar al club") + "</small></button>")
        .join("") || "Sin jugadores";
    panel(me.team.name, "<p>Los cambios se aplicarán a futuras temporadas.</p><h3>Plantilla actual</h3>" + section(true) + "<h3>Jugadores libres</h3>" + section(false));
    document.querySelectorAll("[data-id]").forEach(
      (btn) =>
        (btn.onclick = async () => {
          const player = players.find((p) => p._id === btn.dataset.id);
          if (!confirm(btn.innerText + " · " + me.team.name + "?")) return;
          try {
            await api("/user/" + player._id, { team: player.team ? null : me.team._id }, "PUT");
            await refresh();
            await squad();
          } catch (err) {
            panel("Plantilla", escapeText(err.message));
          }
        }),
    );
  } catch (err) {
    panel("Plantilla", escapeText(err.message));
  }
}
function management() {
  if (!admin()) return squad();
  const canClose = !league.closed && games.every((m) => m.played);
  panel(
    "Administración",
    `<button type="button" id="users">Usuarios y plantillas</button>
    ${canClose ? '<button type="button" id="finish">Cerrar temporada</button>' : ""}
    <h3>Nueva temporada</h3><p>Se copiarán las plantillas actuales y se generará una jornada por semana. Los cambios posteriores de club se aplicarán a futuras temporadas.</p>
    ${field("name", "Nombre", "", "text", 'maxlength="40"')}${field("start", "Primera jornada", "", "date")}`,
    "Crear temporada",
    async (data) => {
      const result = await api("/league", data);
      location.href = "?season=" + result.id + "#partidos";
    },
  );
  $("users").onclick = () => users();
  if (canClose)
    $("finish").onclick = async () => {
      if (!confirm("¿Cerrar esta temporada? Los resultados quedarán bloqueados.")) return;
      try {
        await api("/league/" + selected, { close: true, version: league.__v }, "PUT");
        location.reload();
      } catch (err) {
        $("panel").querySelector("[role=alert]").textContent = err.message;
      }
    };
}
async function users(page = 1) {
  try {
    const [list, current] = await Promise.all([api("/user/?limit=12&page=" + page), api("/league")]);
    panel("Usuarios y plantillas", list.data.map((u, i) => `<button type="button" class="user" data-user="${i}" ${u.rol === "ADMIN" ? "disabled" : ""}>${escapeText(u.firstName + " " + u.lastName)}<small>${role(u.rol)} · ${escapeText(u.team?.name || "Sin club")}</small></button>`).join("") + `<p><button type="button" id="prev" ${page === 1 ? "disabled" : ""}>‹</button> ${page} / ${list.totalPages} <button type="button" id="next" ${page >= list.totalPages ? "disabled" : ""}>›</button></p>`);
    $("prev").onclick = () => users(page - 1);
    $("next").onclick = () => users(page + 1);
    document.querySelectorAll("[data-user]").forEach(
      (btn) =>
        (btn.onclick = () => {
          const u = list.data[btn.dataset.user];
          panel(
            "Editar usuario",
            names(u) +
              `<label>Rol<select name="rol"><option value="PLAYER">Jugador</option><option value="MANAGER" ${u.rol === "MANAGER" ? "selected" : ""}>Entrenador</option></select></label>
      <label>Club<select name="team"><option value="">Sin club</option>${current.teams.map((t) => `<option value="${t.id}" ${t.id === u.team?._id ? "selected" : ""}>${escapeText(t.name)}</option>`).join("")}</select></label><p>Las temporadas ya creadas mantienen sus plantillas.</p>`,
            "Guardar cambios",
            async (data) => {
              await api("/user/" + u._id, { ...data, team: data.team || null }, "PUT");
              await refresh();
              await users(page);
            },
          );
        }),
    );
  } catch (err) {
    panel("Usuarios", escapeText(err.message));
  }
}
function roster(name) {
  const team = league.teams.find((t) => t.name === name);
  const people = league.people.filter((p) => p.team === team?.id);
  return `<details><summary>Plantilla · ${people.length}</summary>${people.map((p) => `<p>${escapeText(p.name)} · ${role(p.rol)}</p>`).join("")}</details>`;
}
function leaderboard() {
  $("title").textContent = "Goleadores";
  document.querySelectorAll("nav a").forEach((a) => a.classList.toggle("active", a.hash === "#goles"));
  $("content").className = "";
  $("content").onclick = null;
  const totals = new Map();
  if (live)
    for (const m of games.filter((m) => m.played)) {
      for (const [ids, club] of [
        [m.home, m.a],
        [m.away, m.b],
      ])
        for (const id of ids) {
          const key = id + ":" + club;
          const item = totals.get(key) || { club, name: league.people.find((p) => p.id === id)?.name || "Sin ficha", count: 0 };
          item.count++;
          totals.set(key, item);
        }
    }
  $("content").innerHTML =
    "<article><h2>Máximos goleadores</h2>" +
    (totals.size
      ? [...totals.values()]
          .sort((a, b) => b.count - a.count)
          .map((t, i) => `<div class="scorer"><b>${i + 1}</b><span>${escapeText(t.name)}</span><span>${badge(t.club)}${escapeText(t.club)}</span><strong>${t.count}</strong></div>`)
          .join("")
      : "<aside>Aún no hay goles con ficha de jugador.</aside>") +
    "</article>";
}
function showGame(m) {
  const edit = admin() && !league.closed;
  const side = (key, club, id) => {
    const players = league.people.filter((p) => p.team === id && p.rol === "PLAYER");
    return "<h3>" + escapeText(club) + "</h3>" + (edit ? players.map((p) => field(key + p.id, escapeText(p.name), m[key].filter((x) => x === p.id).length, "number", 'min="0" max="50"')).join("") || "Sin jugadores" : m[key].map((id) => escapeText(league.people.find((p) => p.id === id)?.name || "Sin ficha")).join(" · ") || "Sin goles");
  };
  panel(
    "Jornada " + m.r,
    `<p>${new Date(m.date).toLocaleDateString("es-ES", { timeZone: "UTC" })} · ${m.played ? m.x + " : " + m.y : "Pendiente"}</p>` + (edit ? "<p>Indica los goles de cada jugador. Guardar marca el partido como disputado.</p>" : "") + side("home", m.a, m.local) + side("away", m.b, m.visitor),
    edit ? "Guardar resultado" : null,
    edit
      ? async (data) => {
          const ids = (key) =>
            Object.keys(data)
              .filter((k) => k.startsWith(key))
              .flatMap((k) => Array(Number(data[k])).fill(k.slice(key.length)));
          await api("/league/" + selected, { index: m.index, version: league.__v, home: ids("home"), away: ids("away") }, "PUT");
          $("panel").close();
          const previous = round;
          await refresh();
          round = previous;
          render();
        }
      : null,
  );
}
