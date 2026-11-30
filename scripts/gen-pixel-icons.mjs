/**
 * Gera src/components/ui/PixelIcon.tsx a partir dos SVGs do pacote `pixelarticons`.
 *
 * Por que gerar em vez de importar em runtime: o barrel do `@nsmr/pixelart-react` é quebrado nas
 * duas builds publicadas, e trazer um pacote de ícones inteiro (1036 SVGs) para usar ~25 é peso
 * morto no bundle. Por que gerar em vez de copiar na mão: path de pixel-art é geometria pura —
 * um caractere errado no meio vira um ícone torto que ninguém revisa. Aqui o que se mantém é uma
 * lista de nomes; a arte vem do pacote, versionada.
 *
 * `pixelarticons` é devDependency: só este script precisa dele, e só na hora de regerar.
 *
 * Uso: node scripts/gen-pixel-icons.mjs
 */
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const svgDir = join(root, "node_modules", "pixelarticons", "svg");
const output = join(root, "src", "components", "ui", "PixelIcon.tsx");
const { version } = JSON.parse(
  readFileSync(join(root, "node_modules", "pixelarticons", "package.json"), "utf8")
);

/** Nome exportado -> arquivo em pixelarticons/svg. Adicionar ícone = adicionar linha e rodar. */
const ICONS = {
  // Controles de formulário e chrome geral
  CheckIcon: "check",
  ChevronDownIcon: "chevron-down",
  SearchIcon: "search",
  LoaderIcon: "loader",
  NotificationIcon: "bell",
  SlidersIcon: "sliders",
  EditIcon: "pencil",
  // Seções da barra lateral (spec 7.3)
  ChatIcon: "message",
  TerminalIcon: "terminal",
  ListIcon: "list-box",
  DockerIcon: "docker",
  FolderIcon: "folder",
  FolderPlusIcon: "folder-plus",
  BookIcon: "book-open",
  GitBranchIcon: "git-branch",
  KanbanIcon: "layout",
  BoxIcon: "box",
  // Ações por item (fechar projeto, duplicar/reiniciar/encerrar sessão)
  CloseIcon: "close",
  CopyIcon: "copy",
  ReloadIcon: "reload",
  // Estado das sessões
  PlayIcon: "play",
  StopIcon: "stop",
  TrashIcon: "trash",
  AlertIcon: "square-alert",
  WarningIcon: "warning-diamond",
  CircleIcon: "circle",
  ZapOffIcon: "zap-off",

  /* Tipos de arquivo da árvore (ver `src/features/files/fileIcons.ts`).
     O app é monocromático por decisão de design, então a FORMA é o único diferenciador — por isso
     linguagens irmãs recebem glifos diferentes (braces/brackets/script/binary) em vez de todas
     caírem num `code` genérico, que devolveria 70 extensões com o mesmo desenho.
     O pacote não tem ícone de linguagem (só marcas: npm, docker, react, github...). */
  FileIcon: "file",
  FileTextIcon: "file-text",
  ArchiveIcon: "archive",
  PackageIcon: "package",
  ImageIcon: "image",
  VideoIcon: "video",
  ClapperboardIcon: "clapperboard",
  MusicIcon: "music",
  WaveformIcon: "audio-waveform",
  HeadphoneIcon: "headphone",
  CodeIcon: "code",
  ScriptIcon: "script",
  BracesIcon: "braces",
  BracketsIcon: "brackets",
  BracketsAngleIcon: "brackets-angle",
  BinaryIcon: "binary",
  AlgorithmIcon: "algorithm",
  HashIcon: "hash",
  GearIcon: "gear",
  DatabaseIcon: "database",
  ServerIcon: "server",
  CloudIcon: "cloud",
  GlobeIcon: "globe",
  LockIcon: "lock",
  KeyIcon: "key",
  ShieldIcon: "shield",
  NpmIcon: "npm",
  PnpmIcon: "pnpm",
  DenoIcon: "deno",
  ReactIcon: "react-solid",
  GithubIcon: "github",
  VercelIcon: "vercel",
  AppleIcon: "apple",
  AndroidIcon: "android",
  LinuxIcon: "linux",
  NoteIcon: "note",
  NotesIcon: "notes",
  NotebookIcon: "notebook",
  ArticleIcon: "article",
  BookmarkIcon: "bookmark",
  ClipboardNoteIcon: "clipboard-note",
  PresentationIcon: "presentation",
  ChartIcon: "chart",
  ChartLineIcon: "chart-line",
  CalculatorIcon: "calculator",
  BlocksIcon: "blocks",
  CpuIcon: "cpu",
  GpuIcon: "gpu",
  CircuitIcon: "circuit-board",
  TestTubeIcon: "test-tube",
  BugIcon: "bug",
  ToolsIcon: "tools",
  LabelIcon: "label",
  FlagIcon: "flag",
  MailIcon: "mail",
  LinkIcon: "link",
  CameraIcon: "camera",
  BrushIcon: "brush",
  SwatchIcon: "colors-swatch",
  ShapesIcon: "shapes",
  MonitorIcon: "monitor",
  KeyboardIcon: "keyboard",
  CoinsIcon: "coins",
  MoneyIcon: "money",
  ReceiptIcon: "receipt",
  InvoiceIcon: "invoice",
  StickyNoteIcon: "sticky-note",
  CardTextIcon: "card-text",
  BulletListIcon: "bulletlist",
  SaveIcon: "save",
  RobotIcon: "robot",
  SparkleIcon: "sparkle",
  StarIcon: "star",
  EyeIcon: "eye",
  CalendarIcon: "calendar",
  ClockIcon: "clock",
  // Chat do celular: anexar, enviar, voltar
  AttachmentIcon: "attachment",
  SendIcon: "send",
  ArrowLeftIcon: "arrow-left",
  // Estudos (Roadmaps, Mentor, Pomodoro, Análises)
  FireIcon: "fire",
  PauseIcon: "pause",
  TrophyIcon: "trophy",
  MapIcon: "map",
  CompassIcon: "compass",
  HourglassIcon: "hourglass",
  TargetIcon: "target",
  ChartBarIcon: "chart-bar-big",
};

/**
 * Estilo "suave" (Aparência → Estilo do app): o mesmo ícone em traço arredondado, do `lucide-static`
 * (ISC, devDependency). Marca sem equivalente no Lucide (npm, deno, vercel…) fica pixel nos dois.
 */
const LUCIDE = {
  CheckIcon: "check",
  ChevronDownIcon: "chevron-down",
  SearchIcon: "search",
  LoaderIcon: "loader-circle",
  NotificationIcon: "bell",
  SlidersIcon: "sliders-horizontal",
  EditIcon: "pencil",
  ChatIcon: "message-square",
  TerminalIcon: "square-terminal",
  ListIcon: "list",
  DockerIcon: "container",
  FolderIcon: "folder",
  FolderPlusIcon: "folder-plus",
  BookIcon: "book-open",
  GitBranchIcon: "git-branch",
  KanbanIcon: "layout-dashboard",
  BoxIcon: "box",
  CloseIcon: "x",
  CopyIcon: "copy",
  ReloadIcon: "refresh-cw",
  PlayIcon: "play",
  StopIcon: "square",
  TrashIcon: "trash-2",
  AlertIcon: "circle-alert",
  WarningIcon: "triangle-alert",
  CircleIcon: "circle",
  ZapOffIcon: "zap-off",
  FileIcon: "file",
  FileTextIcon: "file-text",
  ArchiveIcon: "archive",
  PackageIcon: "package",
  ImageIcon: "image",
  VideoIcon: "video",
  ClapperboardIcon: "clapperboard",
  MusicIcon: "music",
  WaveformIcon: "audio-waveform",
  HeadphoneIcon: "headphones",
  CodeIcon: "code",
  ScriptIcon: "scroll-text",
  BracesIcon: "braces",
  BracketsIcon: "brackets",
  BracketsAngleIcon: "code-xml",
  BinaryIcon: "binary",
  AlgorithmIcon: "workflow",
  HashIcon: "hash",
  GearIcon: "settings",
  DatabaseIcon: "database",
  ServerIcon: "server",
  CloudIcon: "cloud",
  GlobeIcon: "globe",
  LockIcon: "lock",
  KeyIcon: "key-round",
  ShieldIcon: "shield",
  NoteIcon: "sticky-note",
  NotesIcon: "notebook-pen",
  NotebookIcon: "notebook",
  ArticleIcon: "newspaper",
  BookmarkIcon: "bookmark",
  ClipboardNoteIcon: "clipboard-list",
  PresentationIcon: "presentation",
  ChartIcon: "chart-pie",
  ChartLineIcon: "chart-line",
  CalculatorIcon: "calculator",
  BlocksIcon: "blocks",
  CpuIcon: "cpu",
  GpuIcon: "microchip",
  CircuitIcon: "circuit-board",
  TestTubeIcon: "test-tube",
  BugIcon: "bug",
  ToolsIcon: "wrench",
  LabelIcon: "tag",
  FlagIcon: "flag",
  MailIcon: "mail",
  LinkIcon: "link",
  CameraIcon: "camera",
  BrushIcon: "brush",
  SwatchIcon: "swatch-book",
  ShapesIcon: "shapes",
  MonitorIcon: "monitor",
  KeyboardIcon: "keyboard",
  CoinsIcon: "coins",
  MoneyIcon: "banknote",
  ReceiptIcon: "receipt",
  InvoiceIcon: "file-spreadsheet",
  StickyNoteIcon: "sticky-note",
  CardTextIcon: "id-card",
  BulletListIcon: "list-checks",
  SaveIcon: "save",
  RobotIcon: "bot",
  SparkleIcon: "sparkles",
  StarIcon: "star",
  EyeIcon: "eye",
  CalendarIcon: "calendar",
  ClockIcon: "clock",
  AttachmentIcon: "paperclip",
  SendIcon: "send",
  ArrowLeftIcon: "arrow-left",
  FireIcon: "flame",
  PauseIcon: "pause",
  TrophyIcon: "trophy",
  MapIcon: "map",
  CompassIcon: "compass",
  HourglassIcon: "hourglass",
  TargetIcon: "target",
  ChartBarIcon: "chart-column",
  StarFilledIcon: "star",
  MicIcon: "mic",
};
const lucideDir = join(root, "node_modules", "lucide-static", "icons");
const lucideVersao = JSON.parse(readFileSync(join(root, "node_modules", "lucide-static", "package.json"), "utf8")).version;
/** Miolo do SVG do Lucide (paths, círculos…), sem o <svg> de fora. */
function lucide(nome) {
  const svg = readFileSync(join(lucideDir, `${LUCIDE[nome]}.svg`), "utf8");
  return svg.slice(svg.indexOf(">", svg.indexOf("<svg")) + 1, svg.lastIndexOf("</svg>")).replace(/\s*\n\s*/g, "").trim();
}
const suave = (nome) => (LUCIDE[nome] ? `, ${JSON.stringify(lucide(nome))}` : "");

/** Desenhados à mão (fora do pacote): entram iguais no fim do arquivo gerado. */
const DESENHADOS = () => `/** Estrela cheia: a conta principal. */
export const StarFilledIcon = makeIcon(
  "M11 1h2v2h-2zM9 3h6v4H9zM1 7h22v4H1zM3 11h18v2H3zM5 13h14v3H5zM5 16h5v2H5zm9 0h5v2h-5zM5 18h3v2H5zm11 0h3v2h-3zM3 20h5v2H3zm13 0h5v2h-5z"${suave("StarFilledIcon")}, true
);

export const MicIcon = makeIcon(
  "M10 2h4v2h2v8h-2v2h-4v-2H8V4h2zM5 9h2v3h2v2h6v-2h2V9h2v3h-2v2h-2v2H9v-2H7v-2H5zm6 7h2v4h-2zm-4 4h10v2H7z"${suave("MicIcon")}
);`;

/**
 * Alguns SVGs do pacote trazem mais de um `<path>` (o `reload`, por exemplo, tem três). Todos são
 * retângulos preenchidos e disjuntos, então concatenar os `d` num só path dá exatamente o mesmo
 * desenho — nenhum depende de fill-rule para se recortar.
 */
function extractPath(name) {
  const svg = readFileSync(join(svgDir, `${name}.svg`), "utf8");
  const paths = [...svg.matchAll(/\sd="([^"]+)"/g)].map((match) => match[1].trim());
  if (paths.length === 0) throw new Error(`${name}.svg não tem nenhum path`);
  return paths.join("");
}

const body = Object.entries(ICONS)
  .map(([exportName, file]) => `export const ${exportName} = makeIcon(\n  "${extractPath(file)}"${suave(exportName)}\n);`)
  .join("\n\n");

const file = `import type { SVGProps } from "react";

/**
 * ARQUIVO GERADO — não editar à mão.
 * Rode \`node scripts/gen-pixel-icons.mjs\` depois de mexer na lista ICONS do script.
 *
 * Ícones pixel-art de \`pixelarticons\` v${version} (MIT), inlineados: o app usa ~${
   Object.keys(ICONS).length
 } dos
 * 1036 do pacote, e nenhum runtime externo entra no bundle por causa disso. No estilo "suave"
 * (\`data-estilo\` no <html>) desenha o equivalente do \`lucide-static\` v${lucideVersao} (ISC).
 */
type IconProps = SVGProps<SVGSVGElement> & { size?: number | string };

const ehSuave = () => typeof document !== "undefined" && document.documentElement.dataset.estilo === "suave";

function makeIcon(path: string, suave?: string, cheio = false) {
  return function Icon({ size = 24, ...props }: IconProps) {
    if (suave && ehSuave()) {
      return (
        <svg xmlns="http://www.w3.org/2000/svg" width={size} height={size} viewBox="0 0 24 24"
          fill={cheio ? "currentColor" : "none"} stroke="currentColor" strokeWidth={2} strokeLinecap="round"
          strokeLinejoin="round" {...props} dangerouslySetInnerHTML={{ __html: suave }} />
      );
    }
    return (
      <svg xmlns="http://www.w3.org/2000/svg" width={size} height={size} viewBox="0 0 24 24" {...props}>
        <path d={path} fill="currentColor" />
      </svg>
    );
  };
}

${body}

${DESENHADOS()}
`;

writeFileSync(output, file, "utf8");
console.log(`PixelIcon.tsx gerado: ${Object.keys(ICONS).length} ícones (pixelarticons ${version}).`);
