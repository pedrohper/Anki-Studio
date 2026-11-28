#!/usr/bin/env node
/**
 * Provisiona o PIN do Anki Studio (modo private) direto no host.
 *
 *   node scripts/configurar-pin.mjs            cria o PIN, ou troca (pede confirmação)
 *   node scripts/configurar-pin.mjs --status   diz se há PIN, sem mostrar nada secreto
 *   node scripts/configurar-pin.mjs --remover  remove o PIN (o app fica fechado, 503)
 *
 * O PIN é digitado de forma oculta num terminal interativo: nunca vai em
 * argumento, variável de ambiente, pipe ou log. Pasta de dados:
 * ANKI_STUDIO_DATA_DIR ou ./data. Mesmo formato de src/lib/server/access-store.ts
 * (scrypt + segredo da geração); trocar o PIN derruba todas as sessões.
 */
import { randomBytes, scryptSync } from "node:crypto";
import { chmodSync, mkdirSync, readFileSync, renameSync, statSync, unlinkSync, writeFileSync } from "node:fs";
import path from "node:path";
import process from "node:process";

const NEW_PIN = /^\d{6,12}$/;
const FLAGS = new Set(["--status", "--remover", "--help", "-h"]);

const dataDir = process.env.ANKI_STUDIO_DATA_DIR || path.join(process.cwd(), "data");
const accessFile = path.join(dataDir, "acesso.json");
const sessionsFile = path.join(dataDir, "sessoes.json");

function fail(message) {
  console.error(`Erro: ${message}`);
  process.exit(1);
}

function ensureDir() {
  mkdirSync(dataDir, { recursive: true, mode: 0o700 });
  if (process.platform === "win32") return;
  try {
    chmodSync(dataDir, 0o700);
  } catch {
    console.warn(`Aviso: não consegui ajustar a permissão de ${dataDir} para 0700.`);
  }
}

function writePrivate(file, content) {
  ensureDir();
  const temp = `${file}.${process.pid}.${randomBytes(4).toString("hex")}.tmp`;
  writeFileSync(temp, content, { mode: 0o600 });
  renameSync(temp, file);
}

/** "missing" | "ok" | "invalid" — sem nunca imprimir o conteúdo. */
function currentState() {
  try {
    statSync(accessFile);
  } catch (error) {
    if (error.code === "ENOENT") return "missing";
    return "invalid";
  }
  try {
    const data = JSON.parse(readFileSync(accessFile, "utf8"));
    const ok =
      data?.version === 1 &&
      typeof data.salt === "string" &&
      typeof data.hash === "string" &&
      typeof data.secret === "string" &&
      data.secret.length >= 16;
    return ok ? "ok" : "invalid";
  } catch {
    return "invalid";
  }
}

/** Lê uma linha sem eco (para o PIN). */
function askHidden(question) {
  return new Promise((resolve) => {
    const input = process.stdin;
    process.stdout.write(question);
    input.setRawMode(true);
    input.resume();
    input.setEncoding("utf8");
    let value = "";
    const onData = (chunk) => {
      for (const char of chunk) {
        if (char === "\u0003") {
          process.stdout.write("\n");
          process.exit(130);
        }
        if (char === "\r" || char === "\n" || char === "\u0004") {
          input.setRawMode(false);
          input.pause();
          input.off("data", onData);
          process.stdout.write("\n");
          resolve(value);
          return;
        }
        if (char === "\u007f" || char === "\b") value = value.slice(0, -1);
        else if (char >= " ") value += char;
      }
    };
    input.on("data", onData);
  });
}

/** Lê uma linha visível (respostas sim/não). */
function ask(question) {
  return new Promise((resolve) => {
    process.stdout.write(question);
    process.stdin.resume();
    process.stdin.setEncoding("utf8");
    process.stdin.once("data", (chunk) => {
      process.stdin.pause();
      resolve(String(chunk).trim());
    });
  });
}

function revokeSessions() {
  writePrivate(sessionsFile, JSON.stringify({ version: 1, sessions: [] }));
}

async function setPin(state) {
  if (state === "invalid") {
    fail(
      `${accessFile} existe mas está ilegível ou inválido. Ele foi preservado; mova-o para outro lugar manualmente e rode de novo.`,
    );
  }
  if (state === "ok") {
    const answer = await ask("Já existe um PIN. Trocar e desconectar todos os aparelhos? [s/N] ");
    if (!/^s(im)?$/i.test(answer)) {
      console.log("Nada mudou: o PIN atual foi preservado.");
      return;
    }
  }
  const pin = await askHidden("Novo PIN (6 a 12 números): ");
  if (!NEW_PIN.test(pin)) fail("o PIN precisa ter de 6 a 12 números. Nada foi gravado.");
  const again = await askHidden("Repita o PIN: ");
  if (again !== pin) fail("os PINs não conferem. Nada foi gravado.");

  const salt = randomBytes(16).toString("base64url");
  const data = {
    version: 1,
    salt,
    hash: scryptSync(pin, Buffer.from(salt, "base64url"), 32).toString("base64url"),
    secret: randomBytes(32).toString("base64url"),
    updatedAt: new Date().toISOString(),
  };
  writePrivate(accessFile, JSON.stringify(data, null, 2));
  revokeSessions();
  console.log(state === "ok" ? "PIN trocado. Todos os aparelhos precisam entrar de novo." : "PIN criado.");
}

async function removePin(state) {
  if (state === "missing") {
    console.log("Não há PIN configurado.");
    return;
  }
  const answer = await ask('Remover o PIN? O app no modo private fica fechado até criar outro. Digite "remover": ');
  if (answer !== "remover") {
    console.log("Nada mudou.");
    return;
  }
  unlinkSync(accessFile);
  revokeSessions();
  console.log("PIN removido.");
}

async function main() {
  const args = process.argv.slice(2);
  const unknown = args.filter((arg) => !FLAGS.has(arg));
  if (unknown.length > 0) {
    fail("argumento desconhecido. O PIN nunca é passado por argumento: rode sem argumentos e digite quando pedir.");
  }
  if (args.includes("--help") || args.includes("-h")) {
    console.log("Uso: node scripts/configurar-pin.mjs [--status | --remover]");
    return;
  }
  const state = currentState();
  if (args.includes("--status")) {
    const label = { missing: "sem PIN", ok: "PIN configurado", invalid: "arquivo de acesso inválido" }[state];
    console.log(`${label} (${accessFile})`);
    return;
  }
  if (!process.stdin.isTTY || !process.stdout.isTTY) {
    fail("rode num terminal interativo (o PIN não pode vir por pipe ou arquivo).");
  }
  if (args.includes("--remover")) await removePin(state);
  else await setPin(state);
}

main().catch((error) => fail(error instanceof Error ? error.message : "falha inesperada."));
