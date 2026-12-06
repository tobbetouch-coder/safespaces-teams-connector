/**
 * `npm run check` — `node --check` över src/, scripts/ och test/.
 *
 * VARFÖR BÅDE DEN HÄR OCH LINTEN. De svarar på olika frågor. Linten läser
 * koden med sin egen parser och letar efter fel i det som står där; den här
 * frågar **Node självt** om filen över huvud taget går att ladda. En fil som
 * linten tycker är fin men som Node vägrar parsa är en funktion som dör vid
 * kallstart i Azure, inte i ett prov — och `npm test` laddar bara det som
 * proven råkar kräva.
 *
 * Varje fil körs i en egen process med `--check`: ingen kod exekveras, bara
 * parsas.
 */

const { spawnSync } = require("node:child_process");
const { readdirSync, statSync } = require("node:fs");
const { join, relative } = require("node:path");

const ROT = join(__dirname, "..");
const MAPPAR = ["src", "scripts", "test"];

function jsFiler(katalog) {
  const ut = [];
  for (const namn of readdirSync(katalog)) {
    const vag = join(katalog, namn);
    if (statSync(vag).isDirectory()) ut.push(...jsFiler(vag));
    else if (namn.endsWith(".js")) ut.push(vag);
  }
  return ut;
}

const filer = MAPPAR.flatMap((m) => jsFiler(join(ROT, m))).sort();
const trasiga = [];

for (const fil of filer) {
  const svar = spawnSync(process.execPath, ["--check", fil], { encoding: "utf8" });
  if (svar.status !== 0) {
    trasiga.push(relative(ROT, fil));
    process.stderr.write(svar.stderr || `${fil}: node --check gav ${svar.status}\n`);
  }
}

if (trasiga.length) {
  console.error(`\nnode --check: ${trasiga.length} av ${filer.length} filer går inte att parsa`);
  process.exit(1);
}

console.log(`node --check: ${filer.length} filer, alla parsar`);
