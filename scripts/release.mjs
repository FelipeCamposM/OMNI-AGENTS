#!/usr/bin/env node
/**
 * Passos da release do OMNI AGENTS, um por chamada. São as etapas "Comando" do fluxo
 * "Release do OMNI AGENTS" (`.omni/fluxos/release.json`), mas também servem na mão.
 *
 *   node scripts/release.mjs validar     versão sincronizada, changelog da versão, tag livre, os testes do CI
 *   node scripts/release.mjs publicar    build do instalador do Windows NESTE PC (assinado), commit de tudo, push
 *                                        da main, tag e rascunho do release com o instalador e o latest.json
 *   node scripts/release.mjs aguardar    confere que o rascunho tem o instalador e o latest.json
 *
 * Só Windows por enquanto: Mac e Linux saíram (o build no GitHub levava ~27 min). O `release.yml`
 * continua no repo para quando voltarem, mas só roda se disparado à mão.
 *   node scripts/release.mjs liberar     tira do rascunho, marca como latest e confere o latest.json público
 *   node scripts/release.mjs registrar   commit + push do roadmap
 *
 * Release normal, NUNCA pre-release: o updater lê `releases/latest`, que ignora pre-releases
 * (ver CLAUDE.md, "Dois tipos de Release").
 */
import { execSync, spawnSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const RAIZ = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const versao = readFileSync(join(RAIZ, "VERSION"), "utf8").trim();
const tag = `v${versao}`;

function falhar(mensagem) {
  console.error(`✗ ${mensagem}`);
  process.exit(1);
}

/** Roda e mostra a saída ao vivo; para tudo se falhar. */
function rodar(comando) {
  console.log(`\n$ ${comando}`);
  const r = spawnSync(comando, { cwd: RAIZ, shell: true, stdio: "inherit" });
  if (r.status !== 0) falhar(`${comando} (código ${r.status})`);
}

/** Roda e devolve o stdout, sem mostrar. */
const ler = (comando) => execSync(comando, { cwd: RAIZ, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();

const esperar = (ms) => new Promise((r) => setTimeout(r, ms));

/** Id da chave (8 bytes) de uma assinatura ou chave pública minisign, que o Tauri guarda em base64. */
const idDaChave = (b64) => Buffer.from(Buffer.from(b64.trim(), "base64").toString("utf8").split("\n")[1], "base64").subarray(2, 10).toString("hex");

/** Instalador NSIS assinado, gerado neste PC. Devolve os arquivos prontos para subir ao release. */
function construirWindows() {
  if (process.platform !== "win32") falhar("o instalador sai do Windows: rode a release no PC com Windows");
  if (!process.env.TAURI_SIGNING_PRIVATE_KEY || !process.env.TAURI_SIGNING_PRIVATE_KEY_PASSWORD) {
    falhar("faltam TAURI_SIGNING_PRIVATE_KEY e TAURI_SIGNING_PRIVATE_KEY_PASSWORD no ambiente (chave ~/.tauri/omni-agents.key)");
  }
  rodar("node scripts/build-engine.mjs --release");
  rodar("npx tauri build --bundles nsis");
  const nsis = join(RAIZ, "target", "release", "bundle", "nsis");
  const nome = `OMNI AGENTS_${versao}_x64-setup.exe`;
  if (!existsSync(join(nsis, nome)) || !existsSync(join(nsis, `${nome}.sig`))) falhar(`o build não gerou ${nome} e a assinatura em ${nsis}`);
  const assinatura = readFileSync(join(nsis, `${nome}.sig`), "utf8").trim();
  // Assinado com outra chave = o updater de todo mundo recusa a atualização. Confere antes de subir.
  const publica = JSON.parse(readFileSync(join(RAIZ, "src-tauri", "tauri.conf.json"), "utf8")).plugins.updater.pubkey;
  if (idDaChave(assinatura) !== idDaChave(publica)) falhar("o instalador foi assinado com uma chave diferente da do app (tauri.conf.json → updater.pubkey)");

  // O GitHub troca o espaço do nome por ponto; subir já com o nome final mantém o link do latest.json certo.
  const pasta = join(RAIZ, "installers", tag);
  rmSync(pasta, { recursive: true, force: true });
  mkdirSync(pasta, { recursive: true });
  const final = nome.replace(/ /g, ".");
  copyFileSync(join(nsis, nome), join(pasta, final));
  copyFileSync(join(nsis, `${nome}.sig`), join(pasta, `${final}.sig`));
  const repo = ler("gh repo view --json nameWithOwner -q .nameWithOwner");
  const plataforma = { signature: assinatura, url: `https://github.com/${repo}/releases/download/${tag}/${final}` };
  writeFileSync(join(pasta, "latest.json"), JSON.stringify({
    version: versao,
    notes: "Instalador para Windows. Veja as novidades dentro do app.",
    pub_date: new Date().toISOString(),
    platforms: { "windows-x86_64": plataforma, "windows-x86_64-nsis": plataforma },
  }, null, 2));
  return [final, `${final}.sig`, "latest.json"].map((f) => `"${join(pasta, f)}"`).join(" ");
}

if (!/^\d+\.\d+\.\d+$/.test(versao)) falhar(`VERSION "${versao}" não é x.y.z`);

const passos = {
  validar() {
    rodar("node scripts/sync-version.mjs --check");
    if (!readFileSync(join(RAIZ, "src/lib/changelog.ts"), "utf8").includes(`"${versao}"`)) {
      falhar(`src/lib/changelog.ts não tem a entrada da ${versao} — sem ela o app não mostra as novidades`);
    }
    if (ler(`git tag -l ${tag}`) || ler(`git ls-remote --tags origin ${tag}`)) falhar(`a tag ${tag} já existe: essa versão já foi publicada`);
    rodar("npm run typecheck");
    rodar("npx vitest run");
    rodar("cargo test -p omni-engine -p omni-core -p omni-protocol");
    rodar("cargo check -p omni-agents");
    console.log(`\nVai entrar na ${tag}:\n${ler("git status --short") || "(nada pendente além do que já está commitado)"}`);
    console.log(`\n✓ ${tag} pronta para publicar`);
  },

  publicar() {
    const ramo = ler("git rev-parse --abbrev-ref HEAD");
    if (ramo !== "main") falhar(`a release sai da main, e a pasta está em "${ramo}"`);
    // Build antes do commit: se falhar, nada foi publicado e a tag continua livre.
    const arquivos = construirWindows();
    rodar("git add -A");
    if (ler("git diff --cached --name-only")) rodar(`git commit -m "release: versao ${versao}"`);
    rodar("git push origin main");
    rodar(`git tag ${tag}`);
    rodar(`git push origin ${tag}`);
    rodar(`gh release create ${tag} ${arquivos} --draft --title "OMNI AGENTS ${tag}" --notes "Instalador para Windows. Veja as novidades dentro do app."`);
    console.log(`\n✓ ${tag} enviada, com o rascunho do release e o instalador do Windows`);
  },

  aguardar() {
    // O build agora roda no `publicar`, neste PC; aqui só confere o rascunho antes de liberar.
    const nomes = ler(`gh release view ${tag} --json assets --jq ".assets[].name"`).split(/\r?\n/);
    for (const falta of ["latest.json", `OMNI.AGENTS_${versao}_x64-setup.exe`, `OMNI.AGENTS_${versao}_x64-setup.exe.sig`]) {
      if (!nomes.includes(falta)) falhar(`o rascunho da ${tag} está sem ${falta}`);
    }
    console.log(`\n✓ rascunho da ${tag} pronto no GitHub (instalador do Windows + latest.json)`);
  },

  async liberar() {
    rodar(`gh release edit ${tag} --draft=false --prerelease=false --latest`);
    const repo = ler("gh repo view --json nameWithOwner -q .nameWithOwner");
    const url = `https://github.com/${repo}/releases/latest/download/latest.json`;
    // O latest.json público é o que o updater de todo mundo lê; o CDN demora um pouco a virar.
    for (let i = 0; i < 12; i++) {
      const lido = await fetch(url).then((r) => (r.ok ? r.json() : null)).catch(() => null);
      if (lido?.version === versao) {
        console.log(`\n✓ ${url} responde ${versao}: a atualização chegou para os usuários`);
        return;
      }
      console.log(`latest.json ainda responde ${lido?.version ?? "nada"}; tentando de novo em 10 s…`);
      await esperar(10_000);
    }
    falhar(`o latest.json público não virou ${versao} em 2 minutos — confira o release ${tag} no GitHub`);
  },

  registrar() {
    rodar("git add roadmaps");
    if (!ler("git diff --cached --name-only")) {
      console.log("Nada novo no roadmap para registrar.");
      return;
    }
    rodar(`git commit -m "docs: registra publicacao da release ${tag}"`);
    rodar("git push origin main");
    console.log("\n✓ roadmap registrado");
  },
};

const passo = passos[process.argv[2]];
if (!passo) falhar(`uso: node scripts/release.mjs <${Object.keys(passos).join("|")}>`);
await passo();
