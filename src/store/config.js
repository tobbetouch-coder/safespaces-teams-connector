// BO-016:s konfigurationstabeller: routing, roles, membership, authority.
// Byt en rad i tabellen → annan routing eller behörighet, utan kodändring.
const { TableClient } = require("@azure/data-tables");
const { ManagedIdentityCredential, DefaultAzureCredential } = require("@azure/identity");
const { slugify } = require("../util/slug");

const konto = process.env.AzureWebJobsStorage__accountName;
const clientId = process.env.AzureWebJobsStorage__clientId;
const klienter = new Map();

function tabell(namn) {
  if (!klienter.has(namn)) {
    if (!konto) throw new Error("AzureWebJobsStorage__accountName saknas");
    const cred = clientId ? new ManagedIdentityCredential(clientId) : new DefaultAzureCredential();
    klienter.set(namn, new TableClient(`https://${konto}.table.core.windows.net`, namn, cred));
  }
  return klienter.get(namn);
}

async function säkra(namn) {
  try { await tabell(namn).createTable(); } catch (e) { if (e.statusCode !== 409) throw e; }
}

async function hämta(namn, partitionKey, rowKey) {
  try { return await tabell(namn).getEntity(partitionKey, rowKey); }
  catch (e) { if (e.statusCode === 404) return null; throw e; }
}

async function lista(namn, filter) {
  const ut = [];
  for await (const r of tabell(namn).listEntities(filter ? { queryOptions: { filter } } : undefined)) ut.push(r);
  return ut;
}

/** site → { teamId, channelId }. Ingen hårdkodad routing i koden. */
async function routing(tenant, site) {
  return hämta("routing", tenant, site);
}

/** aadObjectId → roll. Membership är runtime-sanningen, seedad statiskt för demon. */
async function rollFörPerson(aadObjectId) {
  const rad = await hämta("membership", "COID", aadObjectId);
  return rad?.role ?? null;
}

/** roll → tillåtna åtgärder. Saknad roll eller saknad rad = default deny. */
async function tillåtnaÅtgärder(role) {
  if (!role) return [];
  const rad = await hämta("authority", "COID", role);
  return (rad?.actions ?? "").split(",").map((s) => s.trim()).filter(Boolean);
}

async function fårGöra(role, action) {
  return (await tillåtnaÅtgärder(role)).includes(action);
}

/** Alla roller som får en viss åtgärd — styr vilka personer som ska få knappar. */
async function rollerSomFår(action) {
  const rader = await lista("authority");
  return rader.filter((r) => (r.actions ?? "").split(",").map((s) => s.trim()).includes(action)).map((r) => r.rowKey);
}

/** Alla personer i en uppsättning roller. */
async function personerIRoller(roller) {
  if (!roller.length) return [];
  const rader = await lista("membership");
  return rader.filter((r) => roller.includes(r.role)).map(person);
}

/**
 * ALLA rader. Kvar för `simulera status` och adminvyer — INTE för utskick.
 *
 * Utskicken går genom `personerFor`, som filtrerar på plats. Står den här
 * i ett utskick igen hamnar Uniontowns personliga kort hos tio kollegor i
 * Sverige, vilket är precis det som gjorde att `membership` krymptes den
 * 29 november.
 */
async function allaPersoner() {
  return (await lista("membership")).map(person);
}

/**
 * Gäller raden för den här platsen?
 *
 * Ren funktion, utan tabell — hela regeln på ett ställe, och provbar.
 *
 *   saknat eller tomt fält → JA. Dagens rader fungerar oförändrat tills
 *   någon fyller i dem; en tom kolumn får aldrig tysta ett larmkort.
 *   `*` → JA.
 *   listan innehåller platsen → JA.
 *
 * BÅDA SIDOR SLUGIFIERAS, med routingens egen `slugify`. Fältet ska bära
 * routing-RowKeys, men den som fyller i det för hand skriver
 * " Securitas-Technology-Uniontown " eller "Securitas Technology
 * Uniontown", och båda betyder samma plats. Att slugifiera en slug ger
 * slugen tillbaka, så det kostar ingenting och räddar en felskrivning.
 *
 * `*` kollas FÖRE slugifieringen: `slugify("*")` är tom sträng, och ett
 * tomt värde betyder något helt annat här.
 */
function gällerPlats(platser, siteSlug) {
  const rått = String(platser ?? "").trim();
  if (!rått) return true;
  const delar = rått.split(",").map((s) => s.trim()).filter(Boolean);
  if (!delar.length) return true;
  if (delar.includes("*")) return true;
  return delar.map((d) => slugify(d)).includes(siteSlug);
}

/**
 * Mottagarna för ett larm i en viss byggnad, med talen loggraden vill ha.
 *
 * `byggnad` slugifieras med SAMMA funktion som routing-uppslaget använder
 * (`src/util/slug.js`), så att nyckeln aldrig kan skilja sig från
 * routing-radens RowKey. En redan slugifierad site går lika bra in —
 * `slugify` av en slug är slugen.
 *
 * FILTRERINGEN GÖRS I MINNET, inte i tabellfrågan. Tabellen har tio rader,
 * och Table Storages filter kan inte uttrycka "kommaseparerad lista
 * innehåller" utan att bli en sträng man inte vågar ändra. Hundra rader
 * och det är värt att göra om; tio är det inte.
 */
async function mottagarurval(byggnad) {
  const site = slugify(byggnad);
  const rader = await lista("membership");
  const personer = rader.filter((r) => gällerPlats(r.platser, site)).map(person);
  return {
    site,
    personer,
    antalAlla: rader.length,
    // Loggraden står i ordern ordagrant: "0 av 10" ska synas direkt när
    // en plats glömts, utan att någon behöver läsa tabellen.
    logg: `mottagare: ${personer.length} av ${rader.length} (platser: ${site || "—"})`,
  };
}

/** Mottagarna för ett larm i en viss byggnad. Allt som skickas går genom den här. */
async function personerFor(byggnad) {
  return (await mottagarurval(byggnad)).personer;
}

/** Membership-raden som korten vill ha den: UPN driver hjälplistans Öppna chatt. */
function person(r) {
  return {
    aadObjectId: r.rowKey,
    role: r.role,
    upn: r.upn ?? "",
    zon: r.zon ?? "",
    namn: r.namn ?? "",
    // Rått fält, för adminvyer och felsökning. Tomt betyder alla platser.
    platser: r.platser ?? "",
  };
}

/** En enskild membership-rad, för knapphanteraren. */
async function personFörAad(aadObjectId) {
  const rad = await hämta("membership", "COID", aadObjectId);
  return rad ? person(rad) : null;
}

module.exports = { tabell, säkra, hämta, lista, routing, rollFörPerson, tillåtnaÅtgärder, fårGöra, rollerSomFår, personerIRoller, allaPersoner, gällerPlats, mottagarurval, personerFor, personFörAad };
