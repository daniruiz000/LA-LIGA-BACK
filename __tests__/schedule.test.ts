import { schedule } from "../src/routes/league.routes";

test("Cada club juega una vez por jornada y visita a cada rival una vez", () => {
  const ids = Array.from({ length: 10 }, (_, i) => String(i));
  const games = schedule(ids, new Date("2027-01-01"));
  expect(games).toHaveLength(90);
  expect(new Set(games.map((g) => g.a + "-" + g.b)).size).toBe(90);
  for (let r = 1; r <= 18; r++) {
    const round = games.filter((g) => g.r === r);
    expect(round.flatMap((g) => [g.a, g.b]).sort()).toEqual(ids);
    expect(round.every((g) => !g.played && g.date.getTime() === Date.UTC(2027, 0, 1 + 7 * (r - 1)))).toBe(true);
  }
});
