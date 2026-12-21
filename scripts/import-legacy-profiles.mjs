import fs from "node:fs/promises";
import fsSync from "node:fs";
import path from "node:path";
import process from "node:process";
import { inflateRawSync } from "node:zlib";

const db = await loadDbModule();
const { Prisma, prisma, Role, UserStatus, VerificationStatus, WalletStatus, LedgerEntryType } = db;

function parseArgs(argv) {
  const args = {};
  for (let i = 2; i < argv.length; i += 1) {
    const current = argv[i];
    if (!current.startsWith("--")) continue;
    const next = argv[i + 1];
    const [key, inlineValue] = current.slice(2).split("=", 2);
    if (inlineValue !== undefined) {
      args[key] = inlineValue;
      continue;
    }
    if (next && !next.startsWith("--")) {
      args[key] = next;
      i += 1;
      continue;
    }
    args[key] = "true";
  }
  return args;
}

function normalizePhone(phone) {
  const digits = String(phone ?? "").trim().replace(/\s+/g, "").replace(/\.0+$/, "");
  if (!digits) throw new Error("Missing phone number");

  let clean = digits.replace(/^\+/, "");
  if (clean.startsWith("0")) {
    clean = `254${clean.slice(1)}`;
  } else if (!clean.startsWith("254")) {
    clean = `254${clean}`;
  }
  return `+${clean}`;
}

function asNumber(value) {
  if (value === null || value === undefined || value === "") return 0;
  const n = Number(String(value).replace(/,/g, ""));
  if (!Number.isFinite(n)) throw new Error(`Invalid numeric value: ${value}`);
  return n;
}

function asDate(value) {
  if (!value) return null;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : d;
}

async function loadDbModule() {
  try {
    return await import("@repo/db");
  } catch {
    return await import("../packages/db/dist/index.js");
  }
}

function parseXlsxFile(filePath) {
  const data = fsSync.readFileSync(filePath);
  const EOCD_SIG = 0x06054b50;
  const CEN_SIG = 0x02014b50;

  function readUInt16LE(buf, off) { return buf.readUInt16LE(off); }
  function readUInt32LE(buf, off) { return buf.readUInt32LE(off); }

  let eocd = -1;
  for (let i = data.length - 22; i >= 0; i -= 1) {
    if (readUInt32LE(data, i) === EOCD_SIG) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error("Invalid xlsx: EOCD not found");
  const entries = readUInt16LE(data, eocd + 10);
  const cdOffset = readUInt32LE(data, eocd + 16);
  const files = new Map();
  let p = cdOffset;
  for (let i = 0; i < entries; i += 1) {
    if (readUInt32LE(data, p) !== CEN_SIG) throw new Error("Invalid xlsx: central directory");
    const compression = readUInt16LE(data, p + 10);
    const compressedSize = readUInt32LE(data, p + 20);
    const uncompressedSize = readUInt32LE(data, p + 24);
    const nameLen = readUInt16LE(data, p + 28);
    const extraLen = readUInt16LE(data, p + 30);
    const commentLen = readUInt16LE(data, p + 32);
    const localOffset = readUInt32LE(data, p + 42);
    const name = data.slice(p + 46, p + 46 + nameLen).toString("utf8");
    const localNameLen = readUInt16LE(data, localOffset + 26);
    const localExtraLen = readUInt16LE(data, localOffset + 28);
    const start = localOffset + 30 + localNameLen + localExtraLen;
    const compressed = data.slice(start, start + compressedSize);
    let content;
    if (compression === 0) content = compressed;
    else if (compression === 8) content = inflateRawSync(compressed);
    else throw new Error(`Unsupported xlsx compression: ${compression}`);
    if (content.length !== uncompressedSize) {
      // keep going; size mismatch on some files is non-fatal for our use
    }
    files.set(name, content);
    p += 46 + nameLen + extraLen + commentLen;
  }
  return files;
}

function readLegacyRows(filePath) {
  const files = parseXlsxFile(filePath);
  const unescapeXml = (s) => String(s)
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, "\"")
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, "&");

  const workbookXml = files.get("xl/workbook.xml")?.toString("utf8");
  const relsXml = files.get("xl/_rels/workbook.xml.rels")?.toString("utf8");
  if (!workbookXml || !relsXml) {
    throw new Error("Invalid xlsx: missing workbook metadata");
  }

  const relMap = new Map();
  for (const match of relsXml.matchAll(/<Relationship[^>]*Id="([^"]+)"[^>]*Target="([^"]+)"/g)) {
    relMap.set(match[1], match[2]);
  }

  const sheetMatch = workbookXml.match(/<sheet[^>]*name="[^"]*"[^>]*sheetId="[^"]*"[^>]*r:id="([^"]+)"/);
  if (!sheetMatch) throw new Error("Invalid xlsx: sheet not found");
  const sheetTarget = relMap.get(sheetMatch[1]);
  if (!sheetTarget) throw new Error("Invalid xlsx: sheet target not found");
  const sheetPath = sheetTarget.startsWith("xl/") ? sheetTarget : `xl/${sheetTarget}`;
  const sheetXml = files.get(sheetPath)?.toString("utf8");
  if (!sheetXml) throw new Error("Invalid xlsx: worksheet missing");

  const sharedStrings = [];
  const sharedXml = files.get("xl/sharedStrings.xml")?.toString("utf8");
  if (sharedXml) {
    for (const match of sharedXml.matchAll(/<si[\s\S]*?<t[^>]*>([\s\S]*?)<\/t>[\s\S]*?<\/si>/g)) {
      sharedStrings.push(unescapeXml(match[1]));
    }
  }

  const rows = [];
  let headers = [];
  for (const rowMatch of sheetXml.matchAll(/<row[^>]*>([\s\S]*?)<\/row>/g)) {
    const rowXml = rowMatch[1];
    const values = [];
    for (const cellMatch of rowXml.matchAll(/<c([^>]*)>([\s\S]*?)<\/c>/g)) {
      const attrs = cellMatch[1];
      const inner = cellMatch[2];
      const ref = (attrs.match(/\br="([^"]+)"/)?.[1]) ?? "";
      const colLetters = ref.replace(/[0-9]/g, "");
      let col = 0;
      for (const ch of colLetters) {
        col = col * 26 + (ch.toUpperCase().charCodeAt(0) - 64);
      }
      col -= 1;
      const type = attrs.match(/\bt="([^"]+)"/)?.[1];
      const raw = inner.match(/<v>([\s\S]*?)<\/v>/)?.[1] ?? inner.match(/<t[^>]*>([\s\S]*?)<\/t>/)?.[1] ?? "";
      const value = type === "s" ? (sharedStrings[Number(raw)] ?? "") : unescapeXml(raw);
      values[col] = value.trim();
    }
    if (!headers.length) {
      headers = values.map((v) => (v ?? "").trim());
      continue;
    }
    const row = {};
    let nonEmpty = false;
    for (let i = 0; i < headers.length; i += 1) {
      const key = headers[i];
      if (!key) continue;
      const value = values[i] ?? "";
      if (String(value).trim() !== "") nonEmpty = true;
      row[key] = String(value).trim();
    }
    if (nonEmpty) rows.push(row);
  }
  return rows;
}

async function main() {
  const args = parseArgs(process.argv);
  const input = args.input;
  if (!input) {
    throw new Error("Usage: node scripts/import-legacy-profiles.mjs --input <profiles.xlsx|legacy-profiles.json>");
  }

  const ext = path.extname(input).toLowerCase();
  let rows;
  if (ext === ".json") {
    const raw = await fs.readFile(input, "utf8");
    rows = JSON.parse(raw);
  } else if (ext === ".xlsx") {
    rows = readLegacyRows(input);
  } else {
    throw new Error(`Unsupported input file: ${input}`);
  }
  if (!Array.isArray(rows)) {
    throw new Error("Input file must be a JSON array");
  }

  console.log(`[import] Loaded ${rows.length} legacy profile rows from ${input}`);
  const dryRun = args["dry-run"] === "true";
  let rowsWithBalance = 0;
  let totalImportedBalance = 0;
  for (const row of rows) {
    const balance = asNumber(row.Balance ?? row.balance ?? 0);
    if (balance !== 0) rowsWithBalance += 1;
    totalImportedBalance += balance;
  }
  console.log(
    `[import] Sheet balance summary | nonZeroRows=${rowsWithBalance} totalBalance=${totalImportedBalance.toFixed(2)}`
  );
  if (dryRun) {
    console.log("[import] Dry run requested; no database writes performed.");
    return;
  }

  let created = 0;
  let updated = 0;
  let funded = 0;
  let balanceAlreadyMatched = 0;

  for (let index = 0; index < rows.length; index += 1) {
    const row = rows[index];
    const phone = normalizePhone(row.MSISDN ?? row.msisdn ?? row.phone);
    const profileId = String(row["Profile ID"] ?? row.profileId ?? "").trim() || null;
    const btag = String(row.BTAG ?? row.btag ?? "").trim() || null;
    const statusRaw = String(row.Status ?? row.status ?? "1").trim();
    const balance = asNumber(row.Balance ?? row.balance ?? 0);
    const createdAt = asDate(row.Created ?? row.created);
    const modifiedAt = asDate(row.Modified ?? row.modified);

    const metadata = {
      source: "profiles.xlsx",
      legacyProfileId: profileId,
      legacyBtag: btag,
      legacyStatus: statusRaw,
      legacyBalance: balance,
      legacyCreatedAt: createdAt?.toISOString() ?? null,
      legacyModifiedAt: modifiedAt?.toISOString() ?? null,
    };

    const result = await prisma.$transaction(async (tx) => {
      const existing = await tx.user.findUnique({
        where: { phone },
        include: { profile: true, wallet: true },
      });

      if (!existing) {
        const user = await tx.user.create({
          data: {
            phone,
            email: null,
            passwordHash: null,
            role: Role.PLAYER,
            status: statusRaw === "1" ? UserStatus.ACTIVE : UserStatus.SUSPENDED,
            verificationStatus: VerificationStatus.VERIFIED,
            profile: {
              create: {
                country: "KE",
                currency: "KES",
                metadata,
              },
            },
          },
        });

        const wallet = await tx.wallet.create({
          data: {
            userId: user.id,
            currency: "KES",
            availableAmount: new Prisma.Decimal(0),
            reservedAmount: new Prisma.Decimal(0),
            status: WalletStatus.ACTIVE,
          },
        });

        if (balance !== 0) {
          const amount = Math.abs(balance);
          const type = balance > 0 ? LedgerEntryType.ADJUSTMENT_CREDIT : LedgerEntryType.ADJUSTMENT_DEBIT;
          await tx.ledgerEntry.create({
            data: {
              walletId: wallet.id,
              userId: user.id,
              type,
              status: "POSTED",
              amount: new Prisma.Decimal(amount),
              currency: "KES",
              balanceBefore: new Prisma.Decimal(0),
              balanceAfter: new Prisma.Decimal(balance),
              idempotencyKey: `legacy-import:${phone}`,
              reference: `profiles.xlsx:${profileId ?? phone}`,
              metadata,
              postedAt: new Date(),
            },
          });
          await tx.wallet.update({
            where: { id: wallet.id },
            data: { availableAmount: new Prisma.Decimal(balance) },
          });
          funded += 1;
        }

        created += 1;
        return { action: "created", userId: user.id };
      }

      await tx.user.update({
        where: { id: existing.id },
        data: {
          status: statusRaw === "1" ? UserStatus.ACTIVE : UserStatus.SUSPENDED,
          verificationStatus: VerificationStatus.VERIFIED,
          profile: {
            upsert: {
              create: {
                country: "KE",
                currency: "KES",
                metadata,
              },
              update: {
                metadata,
              },
            },
          },
        },
      });

      const wallet = existing.wallet ?? (await tx.wallet.create({
        data: {
          userId: existing.id,
          currency: "KES",
          availableAmount: new Prisma.Decimal(0),
          reservedAmount: new Prisma.Decimal(0),
          status: WalletStatus.ACTIVE,
        },
      }));

      if (balance !== 0) {
        const current = Number(wallet.availableAmount);
        if (current !== balance) {
          const delta = balance - current;
          const amount = Math.abs(delta);
          const type = delta > 0 ? LedgerEntryType.ADJUSTMENT_CREDIT : LedgerEntryType.ADJUSTMENT_DEBIT;
          await tx.ledgerEntry.create({
            data: {
              walletId: wallet.id,
              userId: existing.id,
              type,
              status: "POSTED",
              amount: new Prisma.Decimal(amount),
              currency: "KES",
              balanceBefore: new Prisma.Decimal(current),
              balanceAfter: new Prisma.Decimal(balance),
              idempotencyKey: `legacy-import:${phone}`,
              reference: `profiles.xlsx:${profileId ?? phone}`,
              metadata,
              postedAt: new Date(),
            },
          });
          await tx.wallet.update({
            where: { id: wallet.id },
            data: { availableAmount: new Prisma.Decimal(balance) },
          });
          funded += 1;
        } else {
          balanceAlreadyMatched += 1;
        }
      }

      updated += 1;
      return { action: "updated", userId: existing.id };
    });

    if ((index + 1) % 100 === 0 || index + 1 === rows.length) {
      console.log(
        `[import] ${index + 1}/${rows.length} processed | created=${created} updated=${updated} funded=${funded}`
      );
    }

    if (result.action === "created") {
      continue;
    }
  }

  console.log(JSON.stringify({ created, updated, funded, balanceAlreadyMatched }, null, 2));
}

main()
  .catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
