import { Router, type Request, type Response, type NextFunction } from "express";
import { Schema, model } from "mongoose";
import { Team } from "../domain/entities/team-entity";
import { User, ROL } from "../domain/entities/user-entity";
import { Match } from "../domain/entities/match-entity";
import { isAuth } from "../domain/services/auth.middleware";

const Season = model(
  "Season",
  new Schema(
    {
      name: { type: String, unique: true, required: true },
      teams: [{ _id: false, id: String, name: String }],
      people: [{ _id: false, id: String, name: String, team: String, rol: String }],
      games: [{ _id: false, a: String, b: String, r: Number, date: Date, played: Boolean, home: [String], away: [String] }],
      closed: { type: Boolean, default: false },
    },
    { optimisticConcurrency: true, timestamps: true },
  ),
);

async function roster() {
  const teams = (await Team.find().sort({ name: 1 })).map((t) => ({ id: t.id as string, name: t.name }));
  const people = (await User.find({ team: { $ne: null }, rol: { $in: [ROL.PLAYER, ROL.MANAGER] } }).select("firstName lastName team rol")).map((p) => ({
    id: p.id as string,
    name: p.firstName + " " + p.lastName.slice(0, 1) + ".",
    team: String(p.team),
    rol: p.rol,
  }));
  return { teams, people };
}
export function schedule(ids: string[], start: Date) {
  const ring = [...ids];
  const games = [];
  for (let r = 1; r < ring.length; r++) {
    for (let i = 0; i < ring.length / 2; i++) {
      const pair = [ring[i], ring[ring.length - 1 - i]];
      if ((i === 0 ? r : i) % 2) pair.reverse();
      games.push({ a: pair[0], b: pair[1], r });
    }
    ring.splice(1, 0, ring.pop() as string);
  }
  return games.concat(games.map(({ a, b, r }) => ({ a: b, b: a, r: r + ring.length - 1 }))).map((g) => ({ ...g, date: new Date(start.getTime() + (g.r - 1) * 604800000), played: false, home: [], away: [] }));
}
export const leagueRouter = Router();
function route(fn: (req: Request, res: Response) => Promise<void>) {
  return (req: Request, res: Response, next: NextFunction) => {
    void fn(req, res).catch((err) => {
      if (err.name === "VersionError" || err.code === 11000) res.status(409).json({ error: "Conflicto de cambios o nombre repetido. Actualiza la liga." });
      else next(err);
    });
  };
}
leagueRouter.get(
  "/",
  route(async (req, res) => {
    const seasons = await Season.find().select("name closed").sort({ _id: -1 });
    const id = req.query.season;
    if (id && id !== "original") {
      const selected = seasons.find((s) => s.id === id);
      const season = selected && (await Season.findById(selected.id).lean());
      if (!season) {
        res.status(404).json({ error: "Temporada desconocida" });
        return;
      }
      res.json({ ...season, seasons });
      return;
    }
    const games = (await Match.find().lean()).map((m) => ({ a: String(m.localTeam), b: String(m.visitorTeam), r: m.round, date: m.date, played: m.played, home: m.goalsLocal, away: m.goalsVisitor }));
    res.json({ ...(await roster()), seasons, games, closed: true });
  }),
);
leagueRouter.use(isAuth, (req, res, next) => {
  if (req.method === "GET" && req.user.rol === ROL.MANAGER && req.user.team) {
    next();
    return;
  }
  if (req.user.rol !== ROL.ADMIN) {
    res.status(403).json({ error: "Solo administración" });
    return;
  }
  next();
});
leagueRouter.get(
  "/squad",
  route(async (req, res) => {
    const players = await User.find({ rol: ROL.PLAYER, team: { $in: [null, req.user.team] } })
      .select("firstName lastName team")
      .sort({ lastName: 1 });
    res.json(players);
  }),
);
leagueRouter.post(
  "/",
  route(async (req, res) => {
    const { name, start } = req.body;
    if (typeof name !== "string" || !name.trim() || name.trim().length > 40 || typeof start !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(start) || !Number.isFinite(Date.parse(start)) || new Date(start).toISOString().slice(0, 10) !== start) {
      res.status(400).json({ error: "Revisa el nombre y la fecha" });
      return;
    }
    const { teams, people } = await roster();
    if (teams.length < 2 || teams.length % 2 || teams.length > 40) {
      res.status(400).json({ error: "Se necesitan entre 2 y 40 clubes, en número par" });
      return;
    }
    const games = schedule(
      teams.map((t) => t.id),
      new Date(start),
    );
    const season = await Season.create({ name: name.trim(), teams, people, games });
    res.status(201).json({ id: season.id });
  }),
);
leagueRouter.put(
  "/:id",
  route(async (req, res) => {
    const season = await Season.findById(req.params.id);
    if (!season || season.closed || season.__v !== req.body.version) {
      res.status(409).json({ error: "Temporada cerrada o modificada. Actualiza la página." });
      return;
    }
    const { index, home, away, close } = req.body;
    if (close === true) {
      if (season.games.some((g) => !g.played)) {
        res.status(400).json({ error: "Quedan encuentros pendientes" });
        return;
      }
      season.closed = true;
    } else {
      const game = season.games[index];
      const valid = (goals: unknown, team?: string) => Array.isArray(goals) && goals.length <= 50 && goals.every((id) => season.people.some((p) => p.id === id && p.team === team && p.rol === ROL.PLAYER));
      if (!Number.isInteger(index) || !game || !valid(home, game.a) || !valid(away, game.b)) {
        res.status(400).json({ error: "Revisa los goleadores de cada equipo" });
        return;
      }
      Object.assign(game, { home, away, played: true });
    }
    await season.save();
    res.json({ ok: true });
  }),
);
