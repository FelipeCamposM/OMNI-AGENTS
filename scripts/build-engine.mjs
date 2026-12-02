import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { copyFileSync, existsSync, mkdirSync, readFileSync, renameSync } from "node:fs";
import { createConnection } from "node:net";
import { resolve } from "node:path";

// Identidade do engine de DESENVOLVIMENTO — espelha `DEV_ENGINE_PORT` e `DEV_DATA_DIR` do
// omni-protocol. **Nunca a do app instalado.**
//
// O único processo capaz de travar `src-tauri/binaries/omni-engine-*.exe` é um engine aberto pelo
// app de dev; o instalado roda de `AppData\Local\OMNI AGENTS`. Esta função antes mirava a porta
// 47321 com o token de `com.omni.agents`, que são do app instalado: toda vez que o binário de dev
// estava em uso, `npm run dev` derrubava o OMNI instalado e todas as sessões abertas nele.
//
// Porta e token de dev são duas travas independentes: mesmo que a porta um dia colida, o engine
// instalado recusa um token que não é o dele.
const DEV_ENGINE_PORT = 47_341;
const DEV_DATA_DIR = "com.omni.agents.dev";

function digest(path) {
  return createHash("sha256").update(readFileSync(path)).digest("hex");
}

function delay(milliseconds) {
  return new Promise((resolveDelay) => setTimeout(resolveDelay, milliseconds));
}

async function shutdownRunningEngine() {
  const localAppData = process.env.LOCALAPPDATA;
  if (!localAppData) return;

  const tokenPath = resolve(localAppData, DEV_DATA_DIR, "engine", "engine.token");
  if (!existsSync(tokenPath)) return;

  const token = readFileSync(tokenPath, "utf8").trim();
  await new Promise((resolveShutdown) => {
    const socket = createConnection({ host: "127.0.0.1", port: DEV_ENGINE_PORT });
    const finish = () => {
      socket.destroy();
      resolveShutdown();
    };
    socket.setTimeout(1_000, finish);
    socket.once("error", finish);
    socket.once("connect", () => {
      socket.end(`${JSON.stringify({ type: "shutdown", token })}\n`);
    });
    socket.once("close", resolveShutdown);
  });
}

async function copyEngine(source, destination) {
  try {
    copyFileSync(source, destination);
    return;
  } catch (error) {
    if (error?.code !== "EBUSY" && error?.code !== "EPERM") throw error;
  }
  // Build de release (versão nova no PC) com o app de dev aberto: o Windows deixa RENOMEAR um .exe em
  // uso, então o engine de dev segue rodando do arquivo antigo e as sessões dele não caem.
  if (release) {
    renameSync(destination, `${destination}.${Date.now()}.antigo`);
    copyFileSync(source, destination);
    return;
  }

  if (existsSync(destination) && digest(source) === digest(destination)) {
    console.log("OMNI Engine já está atualizado; mantendo a instância em execução.");
    return;
  }

  console.log("OMNI Engine em execução está desatualizado; reiniciando o sidecar...");
  await shutdownRunningEngine();
  for (let attempt = 0; attempt < 50; attempt += 1) {
    try {
      copyFileSync(source, destination);
      return;
    } catch (error) {
      if (error?.code !== "EBUSY" && error?.code !== "EPERM") throw error;
      await delay(100);
    }
  }
  // Parar aqui é o comportamento certo, não uma falha a contornar: o processo que trava o binário
  // não respondeu ao shutdown de dev, e a alternativa seria matar às cegas — que é justamente o que
  // derrubava o app instalado.
  throw new Error(
    `Não foi possível atualizar o OMNI Engine de desenvolvimento em ${destination}: outro processo ` +
      `está usando o arquivo. O app instalado não foi tocado. Feche o app de dev ` +
      `(ou encerre o processo omni-engine) e rode de novo.`,
  );
}

const release = process.argv.includes("--release");
execFileSync(process.execPath, [resolve("node_modules/vite/bin/vite.js"), "build", "--config", "vite.mobile.config.ts"], { cwd: resolve("."), stdio: "inherit" });
const profile = release ? "release" : "debug";
const engineTarget = resolve("target-engine");
const extension = process.platform === "win32" ? ".exe" : "";

// `--target <triple>`: build de release para outra arquitetura (CI). Sem ele, a da máquina — o
// Tauri procura o sidecar como `binaries/omni-engine-<triple>`, então o nome tem que bater.
const targetIndex = process.argv.indexOf("--target");
const requested = targetIndex >= 0 ? process.argv[targetIndex + 1] : process.env.TAURI_ENV_TARGET_TRIPLE;
const host = execFileSync("rustc", ["-vV"], { encoding: "utf8" }).match(/^host: (\S+)/m)[1]; // sem `$`: no Windows a linha termina em \r
const triple = requested ?? host;

/**
 * Flags do whisper.cpp (voz), que o `whisper-rs-sys` compila com CMake:
 * - `GGML_NATIVE=OFF`: sem isso ele usa as instruções da CPU **da máquina do build** — o binário do CI
 *   travaria com "instrução ilegal" no PC de quem tem outro processador. Em x86_64 fica o piso
 *   AVX2/FMA/F16C/BMI2 (Haswell, 2013+); o engine confere a CPU antes de carregar o modelo.
 * - MSVC: o crate `cmake` sobrescreve `CMAKE_<LANG>_FLAGS_RELEASE` sem o `/O2`, e a transcrição saía
 *   ~10x mais lenta. Aqui vão as flags de Release completas.
 */
function whisperEnv(target) {
  const env = { GGML_NATIVE: "OFF" };
  if (target.startsWith("x86_64")) Object.assign(env, { GGML_AVX: "ON", GGML_AVX2: "ON", GGML_FMA: "ON", GGML_F16C: "ON" });
  if (target.includes("msvc")) {
    const flags = "-O2 -Ob2 -DNDEBUG -MD";
    Object.assign(env, { CMAKE_C_FLAGS_RELEASE: flags, CMAKE_CXX_FLAGS_RELEASE: `${flags} -utf-8` });
  }
  return env;
}

/** O whisper.cpp precisa de CMake e de libclang (bindgen). No Windows o CMake vem com o Visual Studio
 *  Build Tools, mas fora do PATH; o libclang só existe com o LLVM instalado. CI e macOS/Linux já têm. */
function ferramentasDoWhisper(env) {
  if (process.platform !== "win32") return env;
  const llvm = resolve(process.env.ProgramFiles ?? "C:\\Program Files", "LLVM", "bin", "libclang.dll");
  if (!env.LIBCLANG_PATH && !existsSync(llvm)) {
    throw new Error("O engine compila o whisper.cpp (prompt por voz), que precisa do LLVM. Instale uma vez com " +
      "`winget install LLVM.LLVM` e abra um terminal novo (ou aponte LIBCLANG_PATH para a pasta do libclang.dll).");
  }
  try { execFileSync("cmake", ["--version"], { stdio: "ignore" }); return env; } catch { /* procura no VS */ }
  try {
    const vswhere = resolve(process.env["ProgramFiles(x86)"] ?? "C:\\Program Files (x86)", "Microsoft Visual Studio", "Installer", "vswhere.exe");
    const vs = execFileSync(vswhere, ["-latest", "-products", "*", "-property", "installationPath"], { encoding: "utf8" }).trim();
    const bin = resolve(vs, "Common7", "IDE", "CommonExtensions", "Microsoft", "CMake", "CMake", "bin");
    // No Windows a chave costuma ser `Path`; duas grafias no mesmo env deixam uma delas de fora.
    const chave = Object.keys(env).find((nome) => nome.toUpperCase() === "PATH") ?? "PATH";
    if (existsSync(resolve(bin, "cmake.exe"))) return { ...env, [chave]: `${env[chave] ?? ""};${bin}` };
  } catch { /* sem VS: o erro do cargo explica */ }
  return env;
}

function buildCrate(crate, target) {
  // Dev fica em 1 núcleo (como sempre foi); a release usa todos — com `-j 1` o engine levava 13 min no CI.
  const cargoArgs = ["build", "-p", crate, ...(release ? [] : ["-j", "1"])];
  if (release) cargoArgs.push("--release");
  if (target) cargoArgs.push("--target", target);
  execFileSync("cargo", cargoArgs, {
    cwd: resolve("."),
    stdio: "inherit",
    env: ferramentasDoWhisper({ ...process.env, ...whisperEnv(target ?? host), CARGO_INCREMENTAL: "0", CARGO_TARGET_DIR: engineTarget }),
  });
  return resolve(engineTarget, ...(target ? [target] : []), profile, `${crate}${extension}`);
}

const buildEngine = (target) => buildCrate("omni-engine", target);

const binaries = resolve("src-tauri", "binaries");
mkdirSync(binaries, { recursive: true });
const destination = resolve(binaries, `omni-engine-${triple}${extension}`);
if (triple === "universal-apple-darwin") {
  // O Tauri monta cada metade do app universal separadamente antes do `lipo`, então procura os
  // sidecars pelos triples de cada arquitetura. Mantenha também o universal: ele é o artefato
  // correto quando a resolução acontece diretamente pelo target pedido ao CLI.
  const targets = ["aarch64-apple-darwin", "x86_64-apple-darwin"];
  const parts = targets.map(buildEngine);
  for (let index = 0; index < targets.length; index += 1) {
    await copyEngine(parts[index], resolve(binaries, `omni-engine-${targets[index]}${extension}`));
  }
  execFileSync("lipo", ["-create", "-output", destination, ...parts], { stdio: "inherit" });
} else {
  await copyEngine(buildEngine(requested && requested !== host ? requested : undefined), destination);
}
// Shim e omni-rag (base de conhecimento, memória e MCP do OMNI) vão ao lado do engine: é ali que ele
// os procura em tempo de execução (`caminho_do_shim`, `caminho_do_rag`).
for (const crate of ["omni-shim", "omni-rag"]) {
  const destino = resolve(binaries, `${crate}-${triple}${extension}`);
  if (triple === "universal-apple-darwin") {
    const targets = ["aarch64-apple-darwin", "x86_64-apple-darwin"];
    const parts = targets.map((target) => buildCrate(crate, target));
    for (let index = 0; index < targets.length; index += 1) {
      await copyEngine(parts[index], resolve(binaries, `${crate}-${targets[index]}${extension}`));
    }
    execFileSync("lipo", ["-create", "-output", destino, ...parts], { stdio: "inherit" });
  } else {
    await copyEngine(buildCrate(crate, requested && requested !== host ? requested : undefined), destino);
  }
}
console.log(`OMNI Engine copiado para src-tauri/binaries/omni-engine-${triple}${extension} (${profile}).`);
console.log(`OMNI Shim e omni-rag copiados para src-tauri/binaries/ (${profile}).`);
