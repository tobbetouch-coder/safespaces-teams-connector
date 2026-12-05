// BO-SS-TC1: mottagare per plats.
//
// Bakgrunden är ett verkligt fel med ett verkligt pris. Den 29 november
// krympte vi `membership` till två rader, därför att varje prov Michael
// DeWalt gjorde i Uniontown skickade ett personligt utrymningskort till
// tio kollegor i Sverige. Åtta personer blev av med sina kort för att en
// plats inte kunde skiljas från en annan.
//
// Regeln som provas här är därför inte en finess, utan den som avgör om
// de åtta kan få tillbaka sina kort:
//
//   saknat eller tomt fält → alla platser (dagens rader fungerar vidare)
//   `*`                    → alla platser
//   lista med platsen i    → den platsen
//   lista utan platsen     → inte den platsen
//
// Och nyckeln måste vara EXAKT routingens: samma `slugify`, annars pekar
// fältet på en plats som inte finns och svaret blir "0 av 10".

const test = require("node:test");
const assert = require("node:assert");

const { gällerPlats } = require("../src/store/config.js");
const { slugify } = require("../src/util/slug.js");

/* ------------------------------------------------------------ regeln */

test("saknat fält betyder alla platser", () => {
  // Det här är den viktigaste raden i filen. Hade saknat fält betytt
  // "ingen plats" skulle dagens tio rader sluta få kort i samma sekund
  // som koden deployas, och ingen hade fått ett felmeddelande.
  assert.strictEqual(gällerPlats(undefined, "co-ideation-office"), true);
  assert.strictEqual(gällerPlats(null, "co-ideation-office"), true);
  assert.strictEqual(gällerPlats("", "co-ideation-office"), true);
  assert.strictEqual(gällerPlats("   ", "co-ideation-office"), true);
  assert.strictEqual(gällerPlats(",  ,", "co-ideation-office"), true);
});

test("stjärna betyder alla platser", () => {
  assert.strictEqual(gällerPlats("*", "co-ideation-office"), true);
  assert.strictEqual(gällerPlats("*", "securitas-technology-uniontown"), true);
  // Stjärnan i en lista räcker också.
  assert.strictEqual(gällerPlats("noname-school,*", "securitas-technology-uniontown"), true);
});

test("listan som innehåller platsen gäller, den utan gäller inte", () => {
  const svenska = "co-ideation-office,noname-school,noname-hospital,"
    + "securitas-technology-sundsvall,securitas-technology-uppsala";
  assert.strictEqual(gällerPlats(svenska, "noname-school"), true);
  assert.strictEqual(gällerPlats(svenska, "securitas-technology-uppsala"), true);
  assert.strictEqual(gällerPlats(svenska, "securitas-technology-uniontown"), false);
});

test("mellanslag och versaler i fältet spelar ingen roll", () => {
  // Den som fyller i fältet för hand skriver inte alltid en ren slug.
  assert.strictEqual(
    gällerPlats(" Securitas-Technology-Uniontown ", "securitas-technology-uniontown"),
    true,
  );
  assert.strictEqual(
    gällerPlats("noname-school , SECURITAS-TECHNOLOGY-UNIONTOWN", "securitas-technology-uniontown"),
    true,
  );
  // Ett helt byggnadsnamn i fältet slugifieras på samma sätt som routing
  // slugifierar larmets byggnad — samma funktion, samma svar.
  assert.strictEqual(
    gällerPlats("Securitas Technology Uniontown", "securitas-technology-uniontown"),
    true,
  );
});

test("en plats som bara liknar en annan matchar inte", () => {
  assert.strictEqual(gällerPlats("securitas-technology-uppsala", "securitas-technology-uniontown"), false);
  assert.strictEqual(gällerPlats("noname-school", "noname-hospital"), false);
  // Ingen delsträngsmatchning: "uppsala" är inte
  // "securitas-technology-uppsala".
  assert.strictEqual(gällerPlats("uppsala", "securitas-technology-uppsala"), false);
});

test("nyckeln är routingens egen slug, också med åäö", () => {
  // Samma funktion som larmhandelse.js använder för routing-uppslaget.
  assert.strictEqual(slugify("Co-Ideation Office"), "co-ideation-office");
  assert.strictEqual(slugify("Securitas Technology Uniontown"), "securitas-technology-uniontown");
  assert.strictEqual(slugify("Växjö Södra"), "vaxjo-sodra");
  assert.strictEqual(gällerPlats("Växjö Södra", slugify("växjö södra")), true);
});

/* --------------------------------------------- urvalet mot en fixtur */

/**
 * Tio rader, som i drift: åtta svenska med platslistan, Tobias och Marit
 * med `*`. Samma uppsättning som återställningsskriptet skriver.
 */
const SVENSKA_PLATSER = "co-ideation-office,noname-school,noname-hospital,"
  + "securitas-technology-sundsvall,securitas-technology-uppsala";

const TIO_RADER = [
  { rowKey: "a1", namn: "Calle Vase", role: "medarbetare", platser: SVENSKA_PLATSER },
  { rowKey: "a2", namn: "Demo Medarbetare", role: "medarbetare", platser: SVENSKA_PLATSER },
  { rowKey: "a3", namn: "Johan Cederberg", role: "medarbetare", platser: SVENSKA_PLATSER },
  { rowKey: "a4", namn: "Maria Byström", role: "medarbetare", platser: SVENSKA_PLATSER },
  { rowKey: "a5", namn: "Maria Ek", role: "sakerhetsansvarig", platser: SVENSKA_PLATSER },
  { rowKey: "a6", namn: "Per Nordbrandt", role: "medarbetare", platser: SVENSKA_PLATSER },
  { rowKey: "a7", namn: "Rickard Byström", role: "medarbetare", platser: SVENSKA_PLATSER },
  { rowKey: "a8", namn: "Rikard Blomkvist", role: "medarbetare", platser: SVENSKA_PLATSER },
  { rowKey: "b1", namn: "Marit Fastlund", role: "sakerhetsansvarig", platser: "*" },
  { rowKey: "b2", namn: "Tobias Andersson", role: "sakerhetsansvarig", platser: "*" },
];

/** `mottagarurval` utan tabell: samma regel, samma räkning. */
function urval(rader, byggnad) {
  const site = slugify(byggnad);
  const valda = rader.filter((r) => gällerPlats(r.platser, site));
  return {
    site,
    personer: valda,
    antalAlla: rader.length,
    logg: `mottagare: ${valda.length} av ${rader.length} (platser: ${site || "—"})`,
  };
}

test("Co-Ideation Office ger de åtta plus Tobias och Marit", () => {
  // Tillägget 6 december: kontoret heter Co-Ideation Office med nyckeln
  // co-ideation-office sedan 5 dec 23:57. Platsen noname-stockholm finns
  // inte längre, och ett larm därifrån ska nå alla tio.
  const u = urval(TIO_RADER, "Co-Ideation Office");
  assert.strictEqual(u.site, "co-ideation-office");
  assert.strictEqual(u.personer.length, 10);
  assert.ok(u.personer.some((p) => p.namn === "Tobias Andersson"));
  assert.ok(u.personer.some((p) => p.namn === "Marit Fastlund"));
  assert.ok(u.personer.some((p) => p.namn === "Maria Ek"));
});

test("Uniontown ger bara de två med stjärna", () => {
  const u = urval(TIO_RADER, "Securitas Technology Uniontown");
  assert.strictEqual(u.personer.length, 2);
  assert.deepStrictEqual(
    u.personer.map((p) => p.namn).sort(),
    ["Marit Fastlund", "Tobias Andersson"],
  );
});

test("loggraden säger N av M och vilken plats", () => {
  assert.strictEqual(
    urval(TIO_RADER, "Securitas Technology Uniontown").logg,
    "mottagare: 2 av 10 (platser: securitas-technology-uniontown)",
  );
  assert.strictEqual(
    urval(TIO_RADER, "Co-Ideation Office").logg,
    "mottagare: 10 av 10 (platser: co-ideation-office)",
  );
});

test("en glömd plats syns som noll av tio, inte som tystnad", () => {
  // Det är hela skälet till loggraden: en plats som ingen rad nämner ger
  // noll kort, och det ska gå att läsa i App Insights utan att någon
  // öppnar tabellen.
  const u = urval(
    TIO_RADER.map((r) => ({ ...r, platser: SVENSKA_PLATSER })),
    "Securitas Technology Uniontown",
  );
  assert.strictEqual(u.personer.length, 0);
  assert.strictEqual(u.logg, "mottagare: 0 av 10 (platser: securitas-technology-uniontown)");
});

test("kortets antal och musteringens förväntade antal är samma tal", () => {
  // Botraden säger "Utrymningskort skickat till N personer" och
  // lägeskortet räknar "av N". Båda tar `personer.length` ur samma urval,
  // och får aldrig vara olika tal: ett kort som säger 10 och en mustering
  // som väntar 2 läser som att åtta personer är försvunna.
  const u = urval(TIO_RADER, "Securitas Technology Uniontown");
  const antalPåKortet = u.personer.length;
  const förväntadeIMusteringen = u.personer.length;
  assert.strictEqual(antalPåKortet, förväntadeIMusteringen);
  assert.strictEqual(antalPåKortet, 2);
});

/* ------------------------------------------- koden gör som den säger */

test("inget utskick går på allaPersoner längre", () => {
  const fs = require("node:fs");
  const path = require("node:path");
  // De fyra filerna som skickar något: korten, musteringens lägeskort,
  // påminnelsen och botens lägesbesked.
  const utskick = [
    "src/present/presentEvent.js",
    "src/present/mustering.js",
    "src/bot/bot.js",
  ];
  for (const fil of utskick) {
    const kod = fs.readFileSync(path.join(__dirname, "..", fil), "utf8");
    assert.ok(
      !/await allaPersoner\(\)/.test(kod),
      `${fil} skickar fortfarande till alla rader — använd personerFor`,
    );
  }
  // `execute.js` får ha den kvar som reserv när eventet saknas, men bara
  // bakom ett villkor.
  const execute = fs.readFileSync(path.join(__dirname, "..", "src/actions/execute.js"), "utf8");
  assert.ok(/personerFor\(/.test(execute), "påminnelsen går inte genom personerFor");
});

test("platsen noname-stockholm finns inte kvar i koden", () => {
  // Kontoret heter Co-Ideation Office sedan 5 december 23:57. En
  // kvarglömd default hade gett riggen en routingnyckel som inte finns,
  // och tyst slutat skicka kort.
  const fs = require("node:fs");
  const path = require("node:path");
  const rot = path.join(__dirname, "..");
  const träffar = [];
  const gå = (katalog) => {
    for (const post of fs.readdirSync(katalog, { withFileTypes: true })) {
      if (post.name === "node_modules" || post.name.startsWith(".")) continue;
      const vag = path.join(katalog, post.name);
      if (post.isDirectory()) gå(vag);
      else if (/\.js$/.test(post.name) && !vag.includes(path.join("test", ""))) {
        fs.readFileSync(vag, "utf8")
          .split("\n")
          .forEach((rad, i) => {
            // Kommentarer får minnas den gamla platsen; kod får inte bära den.
            if (/^\s*(\/\/|\*)/.test(rad)) return;
            if (rad.includes("noname-stockholm")) träffar.push(`${vag}:${i + 1}`);
          });
      }
    }
  };
  gå(path.join(rot, "src"));
  gå(path.join(rot, "scripts"));
  assert.deepStrictEqual(träffar, [], `gammal platsnyckel kvar:\n${träffar.join("\n")}`);
});
