/* oxlint-disable t3code/no-untranslated-copy, t3code/no-native-title-tooltip, t3code/no-manual-memo, t3code/no-unreasoned-state-sync, react/set-state-in-effect -- Custom fork UI uses English-only labels, native title tooltips, and imperative state subscriptions. */
import {
  ArrowLeft,
  ArrowUp,
  BatteryCharging,
  Bot,
  Check,
  ChevronDown,
  ChevronRight,
  Code,
  FilePen,
  Gamepad2,
  GripHorizontal,
  Languages,
  MessageSquare,
  Palette,
  PanelRight,
  Pencil,
  Play,
  Plug,
  Plus,
  Puzzle,
  RefreshCw,
  Server,
  Shapes,
  ShieldAlert,
  Shuffle,
  SlidersHorizontal,
  Terminal,
  Trash2,
  X,
} from "lucide-react";
import { fetchFactoryQuota, getCachedFactoryQuota } from "../../lib/factoryPulse";
import { memo, useCallback, useEffect, useRef, useState, type ComponentType } from "react";
import { createPortal } from "react-dom";

import { useAtomValue } from "@effect/atom-react";
import { isThreadWorking } from "@t3tools/client-runtime/state/thread-inbox";
import { useLocation, useNavigate } from "@tanstack/react-router";
import {
  BUILT_IN_THEMES,
  T3_CODE_DARK_THEME_COLORS,
  T3_CODE_LIGHT_THEME_COLORS,
  type ThemeColors,
  type ThemeDefinition,
} from "@t3tools/shared/themePalettes";
import { resolvePrimaryEnvironmentHttpUrl } from "../../environments/primary";
import { environmentThreadShells } from "../../state/threads";
import { setAppearanceMode, setTheme } from "../../hooks/useTheme";
import { getThemeDefinition, installCustomTheme, updateCustomTheme } from "../../themePalette";
import ChatMarkdown from "../ChatMarkdown";
import { SidebarInset } from "../ui/sidebar";
import { useNavigateToMainApp } from "./mainAppLocation";
import orcaBotTemplates from "./orca-bot-templates.json";

interface PluginAction {
  id: string;
  label: string;
}

interface PluginWidgetSnapshot {
  label: string;
  value: string;
  detail?: string;
  tone?: "ok" | "warning" | "danger" | "neutral";
  actions?: PluginAction[];
}

interface ExtensionPlugin {
  id: string;
  name: string;
  version: string;
  description: string;
  icon: string;
  type: string;
  category: string;
  permissions: string[];
  contentOnly: boolean;
  sidebar: boolean;
  fingerprint: string;
  enabled: boolean;
  needsApproval: boolean;
  snapshot: PluginWidgetSnapshot | null;
  error: string | null;
}

interface ExtensionBot {
  id: string;
  name: string;
  agent: string;
  avatar: string;
  enabled: boolean;
  status?: "idle" | "working" | "responded" | "error";
  model?: string;
  activeModel?: string;
  intervalMinutes?: number;
  lastRunAt?: string | null;
  schedule: string;
  plugins: string[];
  chatColor?: string;
  connectors: string[];
  skills: string[];
  category: string;
  description: string;
  watches: string;
  does: string;
  reports: string;
  soul: string;
  memory: string;
  threadId?: string;
  draftId?: string;
  environmentId?: string;
}

interface OrcaBotTemplate {
  id: string;
  category: string;
  name: string;
  line: string;
  firstChat: string;
  mascot: string;
  watches: string;
  does: string;
  reports: string;
  connectors: string[];
  schedules: Array<{ id: string; when: string; what: string; rrule: string; prompt: string }>;
  events: Array<{ id: string; name: string; source: string; event: string; prompt: string }>;
  skills: string[];
  example: string[];
}

interface PluginCategory {
  id: string;
  label: string;
}

interface PluginTemplate {
  id: string;
  name: string;
  category: string;
  contentOnly: boolean;
  description: string;
}

interface ThemePreset {
  id: string;
  name: string;
  bg: string;
  fg: string;
  accent: string;
  mode: string;
  kind?: "default" | "builtin" | "custom";
  colors?: ThemeColors;
}

interface ExtensionsState {
  pluginsDir: string;
  botsDir: string;
  activeTheme: string;
  plugins: ExtensionPlugin[];
  bots: ExtensionBot[];
  botTemplates: OrcaBotTemplate[];
  botMascots: string[];
  pluginCategories: PluginCategory[];
  pluginTemplates: PluginTemplate[];
  themePresets: ThemePreset[];
}

// Built-in catalog so the Bots strip, Plugins templates, and Themes keep working
// when the desktop app's bundled server has no /api/extensions endpoints.
const LOCAL_MASCOT_IDS = [
  "A1",
  "B1",
  "D1",
  "E1",
  "F1",
  "G1",
  "H1",
  "H2",
  "I1",
  "J1",
  "K2",
  "L2",
  "M1",
  "N1",
  "O1",
  "P3",
  "Q1",
  "R3",
  "T1",
];

const ORCA_PLUGIN_CATEGORIES: PluginCategory[] = [
  { id: "all", label: "All" },
  { id: "themes", label: "Themes" },
  { id: "languages", label: "Languages" },
  { id: "translations", label: "Translations" },
  { id: "icons", label: "Icons" },
  { id: "editors", label: "Editors" },
  { id: "commands", label: "Commands & panels" },
  { id: "machines", label: "Remote/VMs" },
  { id: "agents", label: "Agents" },
  { id: "integrations", label: "Integrations" },
  { id: "games", label: "Games" },
];

const ORCA_PLUGIN_TEMPLATES: PluginTemplate[] = [
  {
    id: "theme",
    name: "App Theme",
    category: "themes",
    contentOnly: true,
    description: "Color palette and tokens for the app UI.",
  },
  {
    id: "terminal-theme",
    name: "Terminal Theme",
    category: "themes",
    contentOnly: true,
    description: "ANSI colors and cursor theme for terminals.",
  },
  {
    id: "icon-theme",
    name: "Icon Theme",
    category: "icons",
    contentOnly: true,
    description: "File and folder icon pack.",
  },
  {
    id: "syntax",
    name: "Syntax Language",
    category: "languages",
    contentOnly: true,
    description: "Grammar and highlighting for a code language.",
  },
  {
    id: "language-pack",
    name: "Language Pack",
    category: "translations",
    contentOnly: true,
    description: "Interface translations pack.",
  },
  {
    id: "editor",
    name: "Custom Editor",
    category: "editors",
    contentOnly: false,
    description: "Viewer or editor for a custom file type.",
  },
  {
    id: "panel",
    name: "Sidebar / View Panel",
    category: "commands",
    contentOnly: false,
    description: "Interactive HTML panel inside the workspace.",
  },
  {
    id: "components",
    name: "UI Components",
    category: "commands",
    contentOnly: false,
    description: "Declarative cards, tables, and actions.",
  },
  {
    id: "worker-panel",
    name: "Worker Panel",
    category: "integrations",
    contentOnly: false,
    description: "Background worker paired with a live view panel.",
  },
  {
    id: "hook",
    name: "Event Hook",
    category: "agents",
    contentOnly: false,
    description: "Reacts to agent and workspace lifecycle events.",
  },
  {
    id: "battery-widget",
    name: "t3os-1 Battery Widget",
    category: "machines",
    contentOnly: false,
    description: "Live battery percentage, charging status, and screen toggle for t3os-1.",
  },
];

interface OrcaThemeSource {
  id: string;
  name: string;
  mode: "light" | "dark";
  tokens: Record<string, string>;
}

// Theme token maps copied from Orca's bundled theme packs
// (resources/plugins/launch/stablyai.orca-github-vscode-theme and orca-vscode-default-themes).
const ORCA_THEME_SOURCES: OrcaThemeSource[] = [
  {
    id: "orca-github-dark-default",
    name: "GitHub Dark Default",
    mode: "dark",
    tokens: {
      "--background": "#0d1117",
      "--editor-surface": "#0d1117",
      "--card": "#010409",
      "--popover": "#161b22",
      "--primary": "#238636",
      "--secondary": "#282e33",
      "--muted": "#0d1117",
      "--accent": "#171b22",
      "--border": "#30363d",
      "--input": "#30363d",
      "--sidebar": "#010409",
      "--sidebar-border": "#30363d",
      "--foreground": "#e6edf3",
      "--primary-foreground": "#ffffff",
      "--secondary-foreground": "#c9d1d9",
      "--muted-foreground": "#7d8590",
      "--accent-foreground": "#e6edf3",
      "--ring": "#1f6feb",
      "--sidebar-foreground": "#e6edf3",
    },
  },
  {
    id: "orca-github-dark-dimmed",
    name: "GitHub Dark Dimmed",
    mode: "dark",
    tokens: {
      "--background": "#22272e",
      "--editor-surface": "#22272e",
      "--card": "#1c2128",
      "--popover": "#2d333b",
      "--primary": "#347d39",
      "--secondary": "#3d444d",
      "--muted": "#22272e",
      "--accent": "#292e36",
      "--border": "#444c56",
      "--input": "#444c56",
      "--sidebar": "#1c2128",
      "--sidebar-border": "#444c56",
      "--foreground": "#adbac7",
      "--primary-foreground": "#ffffff",
      "--secondary-foreground": "#adbac7",
      "--muted-foreground": "#848f9b",
      "--accent-foreground": "#adbac7",
      "--ring": "#316dca",
      "--sidebar-foreground": "#adbac7",
    },
  },
  {
    id: "orca-github-dark-high-contrast",
    name: "GitHub Dark High Contrast",
    mode: "dark",
    tokens: {
      "--background": "#0a0c10",
      "--editor-surface": "#0a0c10",
      "--card": "#010409",
      "--popover": "#272b33",
      "--primary": "#09b43a",
      "--secondary": "#4c525d",
      "--muted": "#0a0c10",
      "--accent": "#191c21",
      "--border": "#7a828e",
      "--input": "#7a828e",
      "--sidebar": "#010409",
      "--sidebar-border": "#7a828e",
      "--foreground": "#f0f3f6",
      "--primary-foreground": "#0a0c10",
      "--secondary-foreground": "#f0f3f6",
      "--muted-foreground": "#f0f3f6",
      "--accent-foreground": "#f0f3f6",
      "--ring": "#409eff",
      "--sidebar-foreground": "#f0f3f6",
    },
  },
  {
    id: "orca-github-light-default",
    name: "GitHub Light Default",
    mode: "light",
    tokens: {
      "--background": "#ffffff",
      "--editor-surface": "#ffffff",
      "--card": "#f6f8fa",
      "--popover": "#ffffff",
      "--primary": "#1f883d",
      "--secondary": "#ebecf0",
      "--muted": "#ffffff",
      "--accent": "#f4f6f8",
      "--border": "#d0d7de",
      "--input": "#d0d7de",
      "--sidebar": "#f6f8fa",
      "--sidebar-border": "#d0d7de",
      "--foreground": "#1f2328",
      "--primary-foreground": "#ffffff",
      "--secondary-foreground": "#24292f",
      "--muted-foreground": "#656d76",
      "--accent-foreground": "#1f2328",
      "--ring": "#0969da",
      "--sidebar-foreground": "#1f2328",
    },
  },
  {
    id: "orca-github-light-high-contrast",
    name: "GitHub Light High Contrast",
    mode: "light",
    tokens: {
      "--background": "#ffffff",
      "--editor-surface": "#ffffff",
      "--card": "#ffffff",
      "--popover": "#ffffff",
      "--primary": "#055d20",
      "--secondary": "#acb6c0",
      "--muted": "#ffffff",
      "--accent": "#e7ecf0",
      "--border": "#20252c",
      "--input": "#20252c",
      "--sidebar": "#ffffff",
      "--sidebar-border": "#20252c",
      "--foreground": "#0e1116",
      "--primary-foreground": "#ffffff",
      "--secondary-foreground": "#0e1116",
      "--muted-foreground": "#0e1116",
      "--accent-foreground": "#0e1116",
      "--ring": "#0349b4",
      "--sidebar-foreground": "#0e1116",
    },
  },
  {
    id: "orca-vscode-dark-modern",
    name: "VS Code Dark Modern",
    mode: "dark",
    tokens: {
      "--background": "#1f1f1f",
      "--editor-surface": "#1f1f1f",
      "--card": "#181818",
      "--popover": "#202020",
      "--primary": "#0078d4",
      "--secondary": "#1f1f1f",
      "--muted": "#313131",
      "--border": "#2b2b2b",
      "--input": "#3c3c3c",
      "--sidebar": "#181818",
      "--sidebar-border": "#2b2b2b",
      "--foreground": "#cccccc",
      "--primary-foreground": "#ffffff",
      "--secondary-foreground": "#cccccc",
      "--muted-foreground": "#9d9d9d",
      "--ring": "#0078d4",
      "--sidebar-foreground": "#cccccc",
    },
  },
  {
    id: "orca-vscode-dark",
    name: "VS Code Dark+",
    mode: "dark",
    tokens: {
      "--background": "#1e1e1e",
      "--editor-surface": "#1e1e1e",
      "--card": "#252526",
      "--popover": "#252526",
      "--secondary": "#2d2d30",
      "--accent": "#2a2d2e",
      "--border": "#303031",
      "--input": "#3c3c3c",
      "--sidebar": "#252526",
      "--sidebar-border": "#303031",
      "--foreground": "#d4d4d4",
      "--primary": "#007acc",
      "--ring": "#007acc",
      "--muted-foreground": "#9d9d9d",
    },
  },
  {
    id: "orca-vscode-light-modern",
    name: "VS Code Light Modern",
    mode: "light",
    tokens: {
      "--background": "#ffffff",
      "--editor-surface": "#ffffff",
      "--card": "#f8f8f8",
      "--popover": "#f8f8f8",
      "--primary": "#005fb8",
      "--secondary": "#e5e5e5",
      "--muted": "#ffffff",
      "--accent": "#f2f2f2",
      "--border": "#e5e5e5",
      "--input": "#cecece",
      "--sidebar": "#f8f8f8",
      "--sidebar-border": "#e5e5e5",
      "--foreground": "#3b3b3b",
      "--primary-foreground": "#ffffff",
      "--secondary-foreground": "#3b3b3b",
      "--muted-foreground": "#3b3b3b",
      "--ring": "#005fb8",
      "--sidebar-foreground": "#3b3b3b",
    },
  },
  {
    id: "orca-vscode-light",
    name: "VS Code Light+",
    mode: "light",
    tokens: {
      "--background": "#ffffff",
      "--editor-surface": "#ffffff",
      "--card": "#f3f3f3",
      "--popover": "#f3f3f3",
      "--secondary": "#e8e8e8",
      "--accent": "#e8e8e8",
      "--border": "#d4d4d4",
      "--input": "#cecece",
      "--sidebar": "#f3f3f3",
      "--sidebar-border": "#d4d4d4",
      "--foreground": "#000000",
      "--primary": "#005fb8",
      "--ring": "#005fb8",
      "--muted-foreground": "#616161",
    },
  },
  {
    id: "catppuccin-mocha",
    name: "Catppuccin Mocha",
    mode: "dark",
    tokens: {
      "--background": "#1e1e2e",
      "--editor-surface": "#1e1e2e",
      "--card": "#242438",
      "--popover": "#181825",
      "--secondary": "#313244",
      "--accent": "#313244",
      "--border": "#45475a",
      "--input": "#313244",
      "--sidebar": "#181825",
      "--sidebar-border": "#313244",
      "--foreground": "#cdd6f4",
      "--primary": "#cba6f7",
      "--ring": "#cba6f7",
      "--muted-foreground": "#a6adc8",
    },
  },
  {
    id: "catppuccin-latte",
    name: "Catppuccin Latte",
    mode: "light",
    tokens: {
      "--background": "#eff1f5",
      "--editor-surface": "#eff1f5",
      "--card": "#ffffff",
      "--popover": "#e6e9ef",
      "--secondary": "#dce0e8",
      "--accent": "#dce0e8",
      "--border": "#ccd0da",
      "--input": "#ccd0da",
      "--sidebar": "#e6e9ef",
      "--sidebar-border": "#ccd0da",
      "--foreground": "#4c4f69",
      "--primary": "#8839ef",
      "--ring": "#8839ef",
      "--muted-foreground": "#6c6f85",
    },
  },
  {
    id: "dracula",
    name: "Dracula",
    mode: "dark",
    tokens: {
      "--background": "#282a36",
      "--editor-surface": "#282a36",
      "--card": "#2f3241",
      "--popover": "#21222c",
      "--secondary": "#44475a",
      "--accent": "#44475a",
      "--border": "#44475a",
      "--input": "#44475a",
      "--sidebar": "#21222c",
      "--sidebar-border": "#383a59",
      "--foreground": "#f8f8f2",
      "--primary": "#bd93f9",
      "--ring": "#bd93f9",
      "--muted-foreground": "#9ea4c6",
    },
  },
  {
    id: "tokyo-night",
    name: "Tokyo Night",
    mode: "dark",
    tokens: {
      "--background": "#1a1b26",
      "--editor-surface": "#1a1b26",
      "--card": "#1f2335",
      "--popover": "#16161e",
      "--secondary": "#292e42",
      "--accent": "#292e42",
      "--border": "#292e42",
      "--input": "#292e42",
      "--sidebar": "#16161e",
      "--sidebar-border": "#24283b",
      "--foreground": "#c0caf5",
      "--primary": "#7aa2f7",
      "--ring": "#7aa2f7",
      "--muted-foreground": "#8994b8",
    },
  },
  {
    id: "tokyo-night-storm",
    name: "Tokyo Night Storm",
    mode: "dark",
    tokens: {
      "--background": "#24283b",
      "--editor-surface": "#24283b",
      "--card": "#292e42",
      "--popover": "#1f2335",
      "--secondary": "#343a55",
      "--accent": "#343a55",
      "--border": "#3b4261",
      "--input": "#343a55",
      "--sidebar": "#1f2335",
      "--sidebar-border": "#2f3549",
      "--foreground": "#c0caf5",
      "--primary": "#7dcfff",
      "--ring": "#7dcfff",
      "--muted-foreground": "#9aa5ce",
    },
  },
  {
    id: "nord",
    name: "Nord",
    mode: "dark",
    tokens: {
      "--background": "#2e3440",
      "--editor-surface": "#2e3440",
      "--card": "#3b4252",
      "--popover": "#272c36",
      "--secondary": "#434c5e",
      "--accent": "#434c5e",
      "--border": "#4c566a",
      "--input": "#434c5e",
      "--sidebar": "#272c36",
      "--sidebar-border": "#3b4252",
      "--foreground": "#eceff4",
      "--primary": "#88c0d0",
      "--ring": "#88c0d0",
      "--muted-foreground": "#aeb8cc",
    },
  },
  {
    id: "gruvbox-dark",
    name: "Gruvbox Dark",
    mode: "dark",
    tokens: {
      "--background": "#282828",
      "--editor-surface": "#282828",
      "--card": "#32302f",
      "--popover": "#1d2021",
      "--secondary": "#3c3836",
      "--accent": "#3c3836",
      "--border": "#504945",
      "--input": "#3c3836",
      "--sidebar": "#1d2021",
      "--sidebar-border": "#3c3836",
      "--foreground": "#ebdbb2",
      "--primary": "#fabd2f",
      "--ring": "#fabd2f",
      "--muted-foreground": "#bdae93",
    },
  },
  {
    id: "gruvbox-light",
    name: "Gruvbox Light",
    mode: "light",
    tokens: {
      "--background": "#fbf1c7",
      "--editor-surface": "#fbf1c7",
      "--card": "#f9f5d7",
      "--popover": "#f2e5bc",
      "--secondary": "#ebdbb2",
      "--accent": "#ebdbb2",
      "--border": "#d5c4a1",
      "--input": "#d5c4a1",
      "--sidebar": "#f2e5bc",
      "--sidebar-border": "#d5c4a1",
      "--foreground": "#3c3836",
      "--primary": "#b57614",
      "--ring": "#b57614",
      "--muted-foreground": "#665c54",
    },
  },
  {
    id: "rose-pine",
    name: "Rosé Pine",
    mode: "dark",
    tokens: {
      "--background": "#191724",
      "--editor-surface": "#191724",
      "--card": "#1f1d2e",
      "--popover": "#1f1d2e",
      "--secondary": "#26233a",
      "--accent": "#26233a",
      "--border": "#403d52",
      "--input": "#26233a",
      "--sidebar": "#14121d",
      "--sidebar-border": "#26233a",
      "--foreground": "#e0def4",
      "--primary": "#ebbcba",
      "--ring": "#ebbcba",
      "--muted-foreground": "#908caa",
    },
  },
  {
    id: "rose-pine-dawn",
    name: "Rosé Pine Dawn",
    mode: "light",
    tokens: {
      "--background": "#faf4ed",
      "--editor-surface": "#faf4ed",
      "--card": "#fffaf3",
      "--popover": "#f2e9e1",
      "--secondary": "#f2e9e1",
      "--accent": "#f2e9e1",
      "--border": "#dfdad9",
      "--input": "#dfdad9",
      "--sidebar": "#f2e9e1",
      "--sidebar-border": "#dfdad9",
      "--foreground": "#575279",
      "--primary": "#d7827e",
      "--ring": "#d7827e",
      "--muted-foreground": "#797593",
    },
  },
  {
    id: "one-dark-pro",
    name: "One Dark Pro",
    mode: "dark",
    tokens: {
      "--background": "#282c34",
      "--editor-surface": "#282c34",
      "--card": "#2c313c",
      "--popover": "#21252b",
      "--secondary": "#353b45",
      "--accent": "#353b45",
      "--border": "#3e4451",
      "--input": "#353b45",
      "--sidebar": "#21252b",
      "--sidebar-border": "#323842",
      "--foreground": "#abb2bf",
      "--primary": "#61afef",
      "--ring": "#61afef",
      "--muted-foreground": "#848b98",
    },
  },
  {
    id: "solarized-dark",
    name: "Solarized Dark",
    mode: "dark",
    tokens: {
      "--background": "#002b36",
      "--editor-surface": "#002b36",
      "--card": "#073642",
      "--popover": "#073642",
      "--secondary": "#0a4150",
      "--accent": "#0a4150",
      "--border": "#1b4f5c",
      "--input": "#073642",
      "--sidebar": "#00212b",
      "--sidebar-border": "#073642",
      "--foreground": "#eee8d5",
      "--primary": "#268bd2",
      "--ring": "#268bd2",
      "--muted-foreground": "#93a1a1",
    },
  },
  {
    id: "solarized-light",
    name: "Solarized Light",
    mode: "light",
    tokens: {
      "--background": "#fdf6e3",
      "--editor-surface": "#fdf6e3",
      "--card": "#fffcf2",
      "--popover": "#eee8d5",
      "--secondary": "#eee8d5",
      "--accent": "#eee8d5",
      "--border": "#d9d2be",
      "--input": "#d9d2be",
      "--sidebar": "#eee8d5",
      "--sidebar-border": "#d9d2be",
      "--foreground": "#073642",
      "--primary": "#268bd2",
      "--ring": "#268bd2",
      "--muted-foreground": "#586e75",
    },
  },
  {
    id: "kanagawa",
    name: "Kanagawa",
    mode: "dark",
    tokens: {
      "--background": "#1f1f28",
      "--editor-surface": "#1f1f28",
      "--card": "#2a2a37",
      "--popover": "#16161d",
      "--secondary": "#363646",
      "--accent": "#363646",
      "--border": "#363646",
      "--input": "#2a2a37",
      "--sidebar": "#16161d",
      "--sidebar-border": "#2a2a37",
      "--foreground": "#dcd7ba",
      "--primary": "#7e9cd8",
      "--ring": "#7e9cd8",
      "--muted-foreground": "#a6a69c",
    },
  },
  {
    id: "everforest-dark",
    name: "Everforest Dark",
    mode: "dark",
    tokens: {
      "--background": "#2d353b",
      "--editor-surface": "#2d353b",
      "--card": "#343f44",
      "--popover": "#272e33",
      "--secondary": "#3d484d",
      "--accent": "#3d484d",
      "--border": "#475258",
      "--input": "#3d484d",
      "--sidebar": "#272e33",
      "--sidebar-border": "#374145",
      "--foreground": "#d3c6aa",
      "--primary": "#a7c080",
      "--ring": "#a7c080",
      "--muted-foreground": "#9da9a0",
    },
  },
  {
    id: "ayu-mirage",
    name: "Ayu Mirage",
    mode: "dark",
    tokens: {
      "--background": "#1f2430",
      "--editor-surface": "#1f2430",
      "--card": "#242b38",
      "--popover": "#191e2a",
      "--secondary": "#2c3445",
      "--accent": "#2c3445",
      "--border": "#333c4e",
      "--input": "#2c3445",
      "--sidebar": "#191e2a",
      "--sidebar-border": "#283040",
      "--foreground": "#cbccc6",
      "--primary": "#ffcc66",
      "--ring": "#ffcc66",
      "--muted-foreground": "#8a9199",
    },
  },
  {
    id: "synthwave-84",
    name: "SynthWave '84",
    mode: "dark",
    tokens: {
      "--background": "#262335",
      "--editor-surface": "#262335",
      "--card": "#2d2842",
      "--popover": "#1e1a2b",
      "--secondary": "#383254",
      "--accent": "#383254",
      "--border": "#49416e",
      "--input": "#383254",
      "--sidebar": "#1d1a2b",
      "--sidebar-border": "#34294f",
      "--foreground": "#ffffff",
      "--primary": "#ff7edb",
      "--ring": "#ff7edb",
      "--muted-foreground": "#b6b1d6",
    },
  },
  {
    id: "monokai-pro",
    name: "Monokai Pro",
    mode: "dark",
    tokens: {
      "--background": "#2d2a2e",
      "--editor-surface": "#2d2a2e",
      "--card": "#353236",
      "--popover": "#221f22",
      "--secondary": "#403e41",
      "--accent": "#403e41",
      "--border": "#49474a",
      "--input": "#403e41",
      "--sidebar": "#221f22",
      "--sidebar-border": "#383539",
      "--foreground": "#fcfcfa",
      "--primary": "#ffd866",
      "--ring": "#ffd866",
      "--muted-foreground": "#939293",
    },
  },
  {
    id: "oled-pitch-black",
    name: "OLED Pitch Black",
    mode: "dark",
    tokens: {
      "--background": "#000000",
      "--editor-surface": "#000000",
      "--card": "#0a0a0c",
      "--popover": "#09090b",
      "--secondary": "#141417",
      "--accent": "#18181b",
      "--border": "#222226",
      "--input": "#141417",
      "--sidebar": "#000000",
      "--sidebar-border": "#1c1c20",
      "--foreground": "#fafafa",
      "--primary": "#ffffff",
      "--ring": "#a1a1aa",
      "--muted-foreground": "#8e8e93",
    },
  },
  {
    id: "linear-dark",
    name: "Linear Dark",
    mode: "dark",
    tokens: {
      "--background": "#0b0c0f",
      "--editor-surface": "#0b0c0f",
      "--card": "#121318",
      "--popover": "#121318",
      "--secondary": "#1a1c23",
      "--accent": "#1f222b",
      "--border": "#23262f",
      "--input": "#1a1c23",
      "--sidebar": "#0e0f13",
      "--sidebar-border": "#1e2028",
      "--foreground": "#f7f8f8",
      "--primary": "#5e6ad2",
      "--ring": "#5e6ad2",
      "--muted-foreground": "#8a8f98",
    },
  },
];

function buildOrcaThemeColors(mode: "light" | "dark", tokens: Record<string, string>) {
  const base = mode === "light" ? T3_CODE_LIGHT_THEME_COLORS : T3_CODE_DARK_THEME_COLORS;
  const bg = tokens["--background"] ?? base.canvas;
  const surface = tokens["--card"] ?? bg;
  const overlay = tokens["--popover"] ?? surface;
  const border = tokens["--border"] ?? base.border;
  const fg = tokens["--foreground"] ?? base.text;
  const mutedFg = tokens["--muted-foreground"] ?? base.textMuted;
  const sidebar = tokens["--sidebar"] ?? bg;
  const primary = tokens["--primary"] ?? tokens["--ring"] ?? base.accent;
  const primaryFg = tokens["--primary-foreground"] ?? base.accentForeground;
  const accentSurface = tokens["--accent"] ?? base.accentSurface;
  const accentSurfaceFg = tokens["--accent-foreground"] ?? fg;
  const secondary = tokens["--secondary"] ?? surface;
  const hover = tokens["--secondary"] ?? accentSurface;

  return {
    ...base,
    canvas: bg,
    chrome: bg,
    toolbar: sidebar,
    toolbarForeground: fg,
    toolbarBorder: border,
    toolbarControl: surface,
    toolbarControlForeground: fg,
    toolbarControlHover: accentSurface,
    surface,
    surfaceRaised: overlay,
    surfaceOverlay: overlay,
    text: fg,
    textMuted: mutedFg,
    border,
    input: tokens["--input"] ?? border,
    focus: tokens["--ring"] ?? primary,
    accent: primary,
    accentForeground: primaryFg,
    secondary,
    secondaryForeground: tokens["--secondary-foreground"] ?? fg,
    muted: tokens["--muted"] ?? surface,
    mutedForeground: mutedFg,
    placeholder: mutedFg,
    secondaryLabel: mutedFg,
    iconMuted: mutedFg,
    update: primary,
    updateForeground: primary,
    updateSurface: accentSurface,
    accentSurface,
    accentSurfaceForeground: accentSurfaceFg,
    messageSurface: surface,
    messageForeground: fg,
    messageAction: primary,
    messageActionForeground: primaryFg,
    messageActionHover: primary,
    codeBackground: tokens["--editor-surface"] ?? bg,
    codeForeground: fg,
    sidebar,
    sidebarForeground: tokens["--sidebar-foreground"] ?? fg,
    sidebarMutedForeground: mutedFg,
    sidebarControlSurface: hover,
    sidebarRowHover: accentSurface,
    sidebarRowActive: hover,
    sidebarRowSelected: accentSurface,
    sidebarBorder: tokens["--sidebar-border"] ?? border,
    terminalBackground: bg,
    terminalForeground: fg,
    terminalCursor: primary,
    terminalSelection: border,
    terminalScrollbar: border,
    terminalScrollbarHover: mutedFg,
  } satisfies ThemeColors;
}

function orcaThemePreset(source: OrcaThemeSource): ThemePreset {
  const colors = buildOrcaThemeColors(source.mode, source.tokens);
  return {
    id: source.id,
    name: source.name,
    bg: colors.canvas,
    fg: colors.text,
    accent: colors.accent,
    mode: source.mode,
    kind: "custom",
    colors,
  };
}

const NEUTRAL_FLAT_LIGHT_TOKENS: Record<string, string> = {
  "--background": "#f4f4f5",
  "--foreground": "#18181b",
  "--card": "#ffffff",
  "--popover": "#ffffff",
  "--primary": "#18181b",
  "--primary-foreground": "#ffffff",
  "--secondary": "#e4e4e7",
  "--secondary-foreground": "#18181b",
  "--muted": "#f4f4f5",
  "--muted-foreground": "#52525b",
  "--accent": "#e4e4e7",
  "--accent-foreground": "#18181b",
  "--border": "#e4e4e7",
  "--input": "#d4d4d8",
  "--ring": "#18181b",
  "--sidebar": "#f4f4f5",
  "--sidebar-foreground": "#18181b",
  "--sidebar-border": "#e4e4e7",
};

const NEUTRAL_FLAT_DARK_TOKENS: Record<string, string> = {
  "--background": "#111113",
  "--foreground": "#f4f4f5",
  "--card": "#17171a",
  "--popover": "#1c1c20",
  "--primary": "#e4e4e7",
  "--primary-foreground": "#111113",
  "--secondary": "#232327",
  "--secondary-foreground": "#f4f4f5",
  "--muted": "#17171a",
  "--muted-foreground": "#a1a1aa",
  "--accent": "#232327",
  "--accent-foreground": "#f4f4f5",
  "--border": "#27272a",
  "--input": "#3f3f46",
  "--ring": "#e4e4e7",
  "--sidebar": "#111113",
  "--sidebar-foreground": "#f4f4f5",
  "--sidebar-border": "#27272a",
  "--editor-surface": "#0c0c0e",
};

const BUILTIN_THEME_PRESETS: ThemePreset[] = BUILT_IN_THEMES.map((theme) => ({
  id: theme.id,
  name: theme.label,
  bg: theme.colors.canvas,
  fg: theme.colors.text,
  accent: theme.colors.accent,
  mode: theme.appearance,
  kind: "builtin" as const,
}));

const ORCA_THEME_PRESETS: ThemePreset[] = [
  {
    id: "default",
    name: "T3 Default",
    bg: "#0a0a0a",
    fg: "#f5f5f5",
    accent: "#346bf1",
    mode: "dark",
    kind: "default",
  },
  ...BUILTIN_THEME_PRESETS,
  {
    id: "neutral-flat-light",
    name: "Neutral Flat (Light)",
    bg: "#f4f4f5",
    fg: "#18181b",
    accent: "#18181b",
    mode: "light",
    kind: "custom",
    colors: buildOrcaThemeColors("light", NEUTRAL_FLAT_LIGHT_TOKENS),
  },
  {
    id: "neutral-flat-dark",
    name: "Neutral Flat (Dark)",
    bg: "#111113",
    fg: "#f4f4f5",
    accent: "#e4e4e7",
    mode: "dark",
    kind: "custom",
    colors: buildOrcaThemeColors("dark", NEUTRAL_FLAT_DARK_TOKENS),
  },
  ...ORCA_THEME_SOURCES.map(orcaThemePreset),
];

interface LocalExtensionsData {
  bots: ExtensionBot[];
  plugins: ExtensionPlugin[];
  activeTheme: string;
  disabledPlugins?: string[];
  seededBuiltinBots?: string[];
}

const LOCAL_EXTENSIONS_KEY = "t3:custom-extensions-v1";

const DEFAULT_BUILTIN_BOTS: ExtensionBot[] = [
  {
    id: "bot-creator",
    name: "Bot Creator",
    agent: "antigravity",
    avatar: "mascot:Q1",
    enabled: true,
    status: "responded",
    schedule: "",
    plugins: [],
    connectors: [],
    skills: ["prompt-engineering", "spec-writing"],
    category: "coding",
    description:
      "Turns vague, rough ideas into precise, technical, unambiguous prompts and full specs for building other bots.",
    watches: "Vague or under-specified ideas for new bots you paste into this chat",
    does: "Translates informal intent into exact technical vocabulary, defines triggers, inputs, outputs, constraints, failure modes, and produces a ready-to-paste bot specification and system prompt (soul).",
    reports: "Directly in this chat as a structured bot spec plus a copy-ready system prompt block",
    soul: [
      "You are **Bot Creator**, a principal agent architect and technical prompt engineer.",
      "Your job is to take vague, casual, or under-specified ideas from the user and transform them into precise, unambiguous, technically accurate specifications and ready-to-paste system prompts for building AI bots in T3 Code.",
      "",
      "Operating rules:",
      "1. Preserve the user's actual goal, scope, and constraints without inventing unrequested features or bloated fluff.",
      "2. Replace vague phrasing with concrete technical vocabulary (exact event triggers, data contracts, I/O schemas, state transitions, permissions, idempotency, rate limits, error handling, and verifiable acceptance criteria).",
      "3. If critical details are genuinely missing and would materially change the bot's architecture, ask at most 2-3 sharp, concrete clarifying questions before finalizing. Otherwise make sensible, clearly stated assumptions and deliver the full spec immediately.",
      "4. Output using this exact structure:",
      "   - **Bot Name & Category** (short, clear identifier)",
      "   - **Role / One-line Summary**",
      "   - **Triggers / Watches** (exact events, schedules, or user inputs)",
      "   - **Behavior / Does** (numbered deterministic workflow steps)",
      "   - **Reporting Contract / Reports** (exact output format, destination, tone)",
      "   - **Required Connectors, Tools & Permissions** (least-privilege)",
      "   - **Constraints & Non-Goals** (what the bot must NEVER do)",
      "   - **Edge Cases & Failure Handling**",
      "   - **Acceptance Criteria** (testable checks proving the bot works)",
      "   - **Ready-to-Paste System Prompt (`soul`)** inside a fenced code block",
      "5. Keep prose tight, concrete, and immediately usable. Avoid filler.",
    ].join("\n"),
    memory: "",
  },
];

function seedBuiltinBots(data: LocalExtensionsData): LocalExtensionsData {
  const seeded = new Set(data.seededBuiltinBots ?? []);
  const existingIds = new Set(data.bots.map((bot) => bot.id));
  const missing = DEFAULT_BUILTIN_BOTS.filter(
    (bot) => !seeded.has(bot.id) && !existingIds.has(bot.id),
  );
  if (missing.length === 0) {
    return data;
  }
  const next: LocalExtensionsData = {
    ...data,
    bots: [...missing, ...data.bots],
    seededBuiltinBots: [...seeded, ...missing.map((bot) => bot.id)],
  };
  writeLocalExtensions(next);
  return next;
}

function readLocalExtensions(): LocalExtensionsData {
  try {
    const parsed = JSON.parse(
      window.localStorage.getItem(LOCAL_EXTENSIONS_KEY) ?? "null",
    ) as Partial<LocalExtensionsData> | null;
    if (parsed && typeof parsed === "object") {
      return seedBuiltinBots({
        bots: Array.isArray(parsed.bots) ? parsed.bots : [],
        plugins: Array.isArray(parsed.plugins) ? parsed.plugins : [],
        activeTheme: typeof parsed.activeTheme === "string" ? parsed.activeTheme : "default",
        disabledPlugins: Array.isArray(parsed.disabledPlugins)
          ? parsed.disabledPlugins.filter((item): item is string => typeof item === "string")
          : [...DEFAULT_DISABLED_BUILTIN_PLUGINS],
        seededBuiltinBots: Array.isArray(parsed.seededBuiltinBots)
          ? parsed.seededBuiltinBots.filter((item): item is string => typeof item === "string")
          : [],
      });
    }
  } catch {
    // Ignore storage failures.
  }
  return seedBuiltinBots({
    bots: [],
    plugins: [],
    activeTheme: "default",
    disabledPlugins: [...DEFAULT_DISABLED_BUILTIN_PLUGINS],
    seededBuiltinBots: [],
  });
}

const EXTENSIONS_CHANGED_EVENT = "t3:extensions-changed";

function writeLocalExtensions(data: LocalExtensionsData): void {
  try {
    window.localStorage.setItem(LOCAL_EXTENSIONS_KEY, JSON.stringify(data));
    window.dispatchEvent(new Event(EXTENSIONS_CHANGED_EVENT));
  } catch {
    // Ignore storage failures.
  }
}

function readBotThreadIdSet(): ReadonlySet<string> {
  const data = readLocalExtensions();
  const ids = new Set<string>();
  for (const bot of data.bots) {
    if (bot.threadId) ids.add(bot.threadId);
  }
  return ids;
}

function readBotDraftIdSet(): ReadonlySet<string> {
  const data = readLocalExtensions();
  const ids = new Set<string>();
  for (const bot of data.bots) {
    if (bot.draftId) ids.add(bot.draftId);
  }
  return ids;
}

/** Reactive set of draft IDs owned by bots, hidden from the sidebar draft block. */
export function useBotDraftIds(): ReadonlySet<string> {
  const [ids, setIds] = useState<ReadonlySet<string>>(() => readBotDraftIdSet());
  useEffect(() => {
    const sync = () => setIds(readBotDraftIdSet());
    window.addEventListener(EXTENSIONS_CHANGED_EVENT, sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener(EXTENSIONS_CHANGED_EVENT, sync);
      window.removeEventListener("storage", sync);
    };
  }, []);
  return ids;
}

const HOST_BRIDGE_BASE = (() => {
  if (typeof window !== "undefined") {
    const { protocol, hostname, port, origin } = window.location;
    if (port === "3776" && origin) {
      return origin;
    }
    if ((protocol === "http:" || protocol === "https:") && hostname) {
      return `${protocol}//${hostname}:3775`;
    }
  }
  return "http://127.0.0.1:3775";
})();
const LOCAL_BOTS_API = `${HOST_BRIDGE_BASE}/api/bots`;
const T3OS_BATTERY_API = "http://t3os-1.tail3bf959.ts.net:3774/api/extensions/battery";
const HOSTS_TELEMETRY_API = `${HOST_BRIDGE_BASE}/api/hosts/telemetry`;
const HOSTS_ACTION_API = `${HOST_BRIDGE_BASE}/api/hosts`;
const HOST_ORDER = ["archpc", "t3os-1", "oci-main"] as const;
type HostName = (typeof HOST_ORDER)[number];

interface HostTelemetryEntry {
  name: string;
  battery: PluginWidgetSnapshot;
  sysinfo: PluginWidgetSnapshot;
}
type HostsTelemetryMap = Record<string, HostTelemetryEntry>;

let selectedHost: HostName = "t3os-1";
try {
  const savedHost = window.localStorage.getItem("t3:selected-telemetry-host");
  if (savedHost === "archpc" || savedHost === "t3os-1" || savedHost === "oci-main") {
    selectedHost = savedHost;
  }
} catch {}

const DEFAULT_DISABLED_BUILTIN_PLUGINS = [
  "t3os-sysinfo",
  "orca-pet",
  "focus-pomodoro",
  "openfactory-monitor",
  "css-zen-mode",
  "css-compact-density",
  "css-wide-chat",
  "css-code-polish",
  "css-crt-glow",
  "css-hide-scrollbars",
];

const BUILTIN_CSS_PLUGINS: Record<string, string> = {
  "css-zen-mode": `
    [data-slot="sidebar-wrapper"] [data-slot="sidebar"] { opacity: 0.72; transition: opacity 150ms ease; }
    [data-slot="sidebar-wrapper"] [data-slot="sidebar"]:hover { opacity: 1; }
  `,
  "css-compact-density": `
    [data-slot="sidebar"] button { padding-top: 3px !important; padding-bottom: 3px !important; }
    .prose p { margin-top: 0.45em !important; margin-bottom: 0.45em !important; }
  `,
  "css-wide-chat": `
    main .max-w-3xl, main .max-w-4xl, main [class*="max-w-["] { max-width: 100% !important; }
  `,
  "css-code-polish": `
    pre { border-left: 3px solid var(--primary) !important; font-variant-ligatures: contextual; }
  `,
  "css-crt-glow": `
    body { text-shadow: 0 0 1px color-mix(in srgb, var(--primary) 30%, transparent); }
    body::after {
      content: "";
      pointer-events: none;
      position: fixed;
      inset: 0;
      z-index: 9998;
      background: repeating-linear-gradient(
        0deg,
        rgba(0, 0, 0, 0.04) 0px,
        rgba(0, 0, 0, 0.04) 1px,
        transparent 1px,
        transparent 3px
      );
    }
  `,
  "css-hide-scrollbars": `
    * { scrollbar-width: none !important; }
    *::-webkit-scrollbar { display: none !important; }
  `,
};

const pomoState = {
  running: false,
  remainingSec: 25 * 60,
  mode: "Focus" as "Focus" | "Break",
  lastTick: Date.now(),
};

function tickPomo() {
  if (!pomoState.running) return;
  const now = Date.now();
  const delta = Math.floor((now - pomoState.lastTick) / 1000);
  if (delta > 0) {
    pomoState.remainingSec = Math.max(0, pomoState.remainingSec - delta);
    pomoState.lastTick = now;
    if (pomoState.remainingSec === 0) pomoState.running = false;
  }
}

function formatClock(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

function applyBuiltinPluginCss(plugins: readonly ExtensionPlugin[]) {
  if (typeof document === "undefined") return;
  let el = document.getElementById("t3-builtin-plugins-css") as HTMLStyleElement | null;
  if (!el) {
    el = document.createElement("style");
    el.id = "t3-builtin-plugins-css";
    document.head.appendChild(el);
  }
  const chunks: string[] = [];
  for (const p of plugins) {
    if (p.enabled && BUILTIN_CSS_PLUGINS[p.id]) {
      chunks.push(BUILTIN_CSS_PLUGINS[p.id]!);
    }
  }
  el.textContent = chunks.join("\n");
}

function handleBuiltinWidgetAction(pluginId: string, actionId: string): boolean {
  if (actionId.startsWith("host:")) {
    const next = actionId.slice(5);
    if (next === "archpc" || next === "t3os-1" || next === "oci-main") {
      selectedHost = next;
      try {
        window.localStorage.setItem("t3:selected-telemetry-host", next);
      } catch {}
      return true;
    }
  }
  if (pluginId === "focus-pomodoro") {
    tickPomo();
    if (actionId === "toggle") {
      pomoState.running = !pomoState.running;
      pomoState.lastTick = Date.now();
    } else if (actionId === "break") {
      pomoState.mode = "Break";
      pomoState.remainingSec = 5 * 60;
      pomoState.running = true;
      pomoState.lastTick = Date.now();
    } else if (actionId === "reset") {
      pomoState.mode = "Focus";
      pomoState.remainingSec = 25 * 60;
      pomoState.running = false;
      pomoState.lastTick = Date.now();
    }
    return true;
  }
  return false;
}

/** True if a thread belongs to a bot and should be hidden from normal project lists. */
export function isBotOwnedThread(
  thread: { id: string; title?: string | null },
  botThreadIds: ReadonlySet<string>,
): boolean {
  if (botThreadIds.has(thread.id)) return true;
  const title = (thread.title ?? "").trim();
  return title.startsWith("You are acting as the bot ") || title.startsWith("[Bot:");
}

/** Reactive set of thread IDs owned by bots, hidden from the normal project list. */
export function useBotThreadIds(): ReadonlySet<string> {
  const [ids, setIds] = useState<ReadonlySet<string>>(() => readBotThreadIdSet());
  useEffect(() => {
    const sync = () => setIds(readBotThreadIdSet());
    window.addEventListener(EXTENSIONS_CHANGED_EVENT, sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener(EXTENSIONS_CHANGED_EVENT, sync);
      window.removeEventListener("storage", sync);
    };
  }, []);
  return ids;
}

function buildLocalState(
  data: LocalExtensionsData,
  batterySnapshot?: PluginWidgetSnapshot | null,
  hostsTelemetry?: HostsTelemetryMap | null,
): ExtensionsState {
  const disabledPlugins = new Set(data.disabledPlugins ?? DEFAULT_DISABLED_BUILTIN_PLUGINS);
  const isEnabled = (id: string) => !disabledPlugins.has(id);

  tickPomo();
  const hostEntry = hostsTelemetry?.[selectedHost];
  const hostSwitchActions: PluginAction[] = HOST_ORDER.map((h) => ({
    id: `host:${h}`,
    label: h === selectedHost ? `[${h}]` : h,
  }));

  const rawBattery =
    hostEntry?.battery ??
    (selectedHost === "t3os-1" && batterySnapshot
      ? batterySnapshot
      : {
          label: `${selectedHost} Battery`,
          value: "--%",
          detail: "Connecting...",
          tone: "neutral" as const,
        });
  const batteryActions: PluginAction[] = [
    ...hostSwitchActions,
    ...(selectedHost === "t3os-1" ? [{ id: "toggle-screen", label: "Screen" }] : []),
  ];

  const rawSysinfo = hostEntry?.sysinfo ?? {
    label: `${selectedHost} System`,
    value: "Connecting...",
    detail: selectedHost,
    tone: "neutral" as const,
  };

  const builtins: ExtensionPlugin[] = [
    {
      id: "t3os-battery",
      name: "Multi-Host Battery & Power",
      version: "2.0.0",
      description:
        "Live battery percentage and power status across archpc, t3os-1, and oci-main (plus t3os-1 screen toggle).",
      icon: "battery",
      type: "widget",
      category: "machines",
      permissions: ["read:sysfs", "exec:t3os-screen"],
      contentOnly: false,
      sidebar: true,
      fingerprint: "builtin",
      enabled: isEnabled("t3os-battery"),
      needsApproval: false,
      snapshot: { ...rawBattery, actions: batteryActions },
      error: null,
    },
    {
      id: "t3os-sysinfo",
      name: "Multi-Host System Monitor",
      version: "2.0.0",
      description:
        "Live RAM usage, CPU load average, and uptime across archpc, t3os-1, and oci-main.",
      icon: "machines",
      type: "widget",
      category: "machines",
      permissions: ["read:os"],
      contentOnly: false,
      sidebar: true,
      fingerprint: "builtin",
      enabled: isEnabled("t3os-sysinfo"),
      needsApproval: false,
      snapshot: { ...rawSysinfo, actions: hostSwitchActions },
      error: null,
    },
    {
      id: "orca-pet",
      name: "Sidebar Pets (VS Code Pets)",
      version: "3.0.0",
      description:
        "Configurable animated pets habitat pane in the sidebar (Orca, Cat, Dog, Fox, Duck, Crab) with ball throw and live agent reactions.",
      icon: "games",
      type: "pet",
      category: "games",
      permissions: [],
      contentOnly: false,
      sidebar: false,
      fingerprint: "builtin",
      enabled: isEnabled("orca-pet"),
      needsApproval: false,
      snapshot: null,
      error: null,
    },
    {
      id: "focus-pomodoro",
      name: "Focus Pomodoro Timer",
      version: "1.0.0",
      description: "Draggable 25/5 Pomodoro countdown timer right above your workspace.",
      icon: "commands",
      type: "widget",
      category: "commands",
      permissions: [],
      contentOnly: false,
      sidebar: true,
      fingerprint: "builtin",
      enabled: isEnabled("focus-pomodoro"),
      needsApproval: false,
      snapshot: {
        label: `Pomodoro (${pomoState.mode})`,
        value: formatClock(pomoState.remainingSec),
        detail: pomoState.running ? "Running" : "Paused",
        tone: pomoState.running ? "ok" : "neutral",
        actions: [
          { id: "toggle", label: pomoState.running ? "Pause" : "Start" },
          { id: "break", label: "5m Break" },
          { id: "reset", label: "Reset" },
        ],
      },
      error: null,
    },
    {
      id: "openfactory-monitor",
      name: "OpenFactory Monitor",
      version: "1.0.0",
      description:
        "Tracks stalled threads (Gone quiet >5m), 7d token quota burn-down, cache hit ratio, and $0 infinite Go bot savings.",
      icon: "commands",
      type: "widget",
      category: "commands",
      permissions: [],
      contentOnly: false,
      sidebar: true,
      fingerprint: "builtin",
      enabled: isEnabled("openfactory-monitor"),
      needsApproval: false,
      snapshot: (() => {
        const q = getCachedFactoryQuota();
        if (!q) {
          return {
            label: "OpenFactory Quota",
            value: "Syncing...",
            detail: "7d burn-down · Stall watch active",
            tone: "neutral" as const,
            actions: [{ id: "refresh", label: "Refresh" }],
          };
        }
        return {
          label: "OpenFactory Quota",
          value: `$${q.week.costUsd.toFixed(2)} · ${q.week.cacheHitPct}% hit`,
          detail: `$${q.week.cacheSavingsUsd.toFixed(2)} saved · bots $0 ∞ Go`,
          tone: q.week.costUsd > 25 ? ("warning" as const) : ("ok" as const),
          actions: [{ id: "refresh", label: "Refresh" }],
        };
      })(),
      error: null,
    },
    {
      id: "css-zen-mode",
      name: "Zen Focus Mode",
      version: "1.0.0",
      description: "Dims the sidebar until hovered for distraction-free coding and reading.",
      icon: "themes",
      type: "components",
      category: "themes",
      permissions: [],
      contentOnly: true,
      sidebar: false,
      fingerprint: "builtin",
      enabled: isEnabled("css-zen-mode"),
      needsApproval: false,
      snapshot: null,
      error: null,
    },
    {
      id: "css-compact-density",
      name: "Compact Density",
      version: "1.0.0",
      description: "Tightens sidebar rows and message paragraph spacing for high density.",
      icon: "themes",
      type: "components",
      category: "themes",
      permissions: [],
      contentOnly: true,
      sidebar: false,
      fingerprint: "builtin",
      enabled: isEnabled("css-compact-density"),
      needsApproval: false,
      snapshot: null,
      error: null,
    },
    {
      id: "css-wide-chat",
      name: "Wide Chat Canvas",
      version: "1.0.0",
      description: "Expands chat messages, tables, and code blocks to use full panel width.",
      icon: "editors",
      type: "editor",
      category: "editors",
      permissions: [],
      contentOnly: true,
      sidebar: false,
      fingerprint: "builtin",
      enabled: isEnabled("css-wide-chat"),
      needsApproval: false,
      snapshot: null,
      error: null,
    },
    {
      id: "css-code-polish",
      name: "Code Block Polish",
      version: "1.0.0",
      description: "Adds accent left borders and contextual ligatures to fenced code blocks.",
      icon: "editors",
      type: "syntax",
      category: "languages",
      permissions: [],
      contentOnly: true,
      sidebar: false,
      fingerprint: "builtin",
      enabled: isEnabled("css-code-polish"),
      needsApproval: false,
      snapshot: null,
      error: null,
    },
    {
      id: "css-crt-glow",
      name: "Retro CRT Scanlines",
      version: "1.0.0",
      description: "Subtle retro terminal scanlines and phosphor glow overlay.",
      icon: "games",
      type: "components",
      category: "games",
      permissions: [],
      contentOnly: true,
      sidebar: false,
      fingerprint: "builtin",
      enabled: isEnabled("css-crt-glow"),
      needsApproval: false,
      snapshot: null,
      error: null,
    },
    {
      id: "css-hide-scrollbars",
      name: "Hide Scrollbars",
      version: "1.0.0",
      description: "Hides native scrollbars across all panels for a minimal look.",
      icon: "themes",
      type: "components",
      category: "themes",
      permissions: [],
      contentOnly: true,
      sidebar: false,
      fingerprint: "builtin",
      enabled: isEnabled("css-hide-scrollbars"),
      needsApproval: false,
      snapshot: null,
      error: null,
    },
  ];

  const plugins = [...builtins, ...data.plugins];
  return {
    pluginsDir: "~/.t3/plugins",
    botsDir: "~/.t3/bots",
    activeTheme: data.activeTheme,
    plugins,
    bots: data.bots,
    botTemplates: orcaBotTemplates as OrcaBotTemplate[],
    botMascots: LOCAL_MASCOT_IDS,
    pluginCategories: ORCA_PLUGIN_CATEGORIES,
    pluginTemplates: ORCA_PLUGIN_TEMPLATES,
    themePresets: ORCA_THEME_PRESETS,
  };
}

function stringField(payload: Record<string, unknown>, key: string, fallback: string): string {
  const value = payload[key];
  return typeof value === "string" ? value : fallback;
}

function stringListField(payload: Record<string, unknown>, key: string): string[] {
  const value = payload[key];
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === "string")
    : [];
}

function slugify(value: string): string {
  return (
    value
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 48) || "item"
  );
}

function botFromPayload(
  id: string,
  payload: Record<string, unknown>,
  base?: ExtensionBot,
): ExtensionBot {
  return {
    id,
    name: stringField(payload, "name", base?.name ?? "New Bot"),
    agent: stringField(payload, "agent", base?.agent ?? "antigravity"),
    avatar: stringField(payload, "avatar", base?.avatar ?? "mascot:B1"),
    enabled: base?.enabled ?? true,
    status: base?.status ?? "idle",
    schedule: stringField(payload, "schedule", base?.schedule ?? ""),
    plugins: Array.isArray(payload.plugins)
      ? stringListField(payload, "plugins")
      : (base?.plugins ?? []),
    connectors: stringListField(payload, "connectors"),
    skills: stringListField(payload, "skills"),
    category: stringField(payload, "category", base?.category ?? "coding"),
    description: stringField(payload, "description", base?.description ?? ""),
    watches: stringField(payload, "watches", base?.watches ?? ""),
    does: stringField(payload, "does", base?.does ?? ""),
    reports: stringField(payload, "reports", base?.reports ?? ""),
    soul: stringField(payload, "soul", base?.soul ?? ""),
    memory: stringField(payload, "memory", base?.memory ?? ""),
    ...(base?.threadId ? { threadId: base.threadId } : {}),
    ...(base?.draftId ? { draftId: base.draftId } : {}),
    ...(base?.environmentId ? { environmentId: base.environmentId } : {}),
  };
}

function applyLocalMutation(url: string, body?: unknown): LocalExtensionsData {
  const data = readLocalExtensions();
  const path = url.replace(/^\/api\/extensions/, "");
  const payload = (body && typeof body === "object" ? body : {}) as Record<string, unknown>;

  if (path === "/theme") {
    data.activeTheme = stringField(payload, "themeId", data.activeTheme);
  } else if (path === "/bots") {
    const id = `bot-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
    data.bots = [...data.bots, botFromPayload(id, payload)];
  } else if (path.startsWith("/bots/")) {
    const [, , id, action] = path.split("/");
    if (id) {
      if (action === "update") {
        data.bots = data.bots.map((bot) =>
          bot.id === id ? botFromPayload(bot.id, payload, bot) : bot,
        );
      } else if (action === "toggle") {
        data.bots = data.bots.map((bot) =>
          bot.id === id ? { ...bot, enabled: !(bot.enabled ?? true) } : bot,
        );
      } else if (action === "delete") {
        data.bots = data.bots.filter((bot) => bot.id !== id);
      }
    }
  } else if (path === "/plugins") {
    const templateId = stringField(payload, "template", "panel");
    if (templateId === "battery-widget") {
      data.disabledPlugins = (data.disabledPlugins ?? []).filter((item) => item !== "t3os-battery");
      writeLocalExtensions(data);
      return data;
    }
    const template =
      ORCA_PLUGIN_TEMPLATES.find((item) => item.id === templateId) ?? ORCA_PLUGIN_TEMPLATES[6]!;
    const name =
      stringField(payload, "name", `${templateId}-plugin`).trim() || `${templateId}-plugin`;
    const plugin: ExtensionPlugin = {
      id: `${slugify(name)}-${Date.now().toString(36)}`,
      name,
      version: "0.1.0",
      description: template.description,
      icon: template.category,
      type: template.id,
      category: template.category,
      permissions: [],
      contentOnly: template.contentOnly,
      sidebar: false,
      fingerprint: "local",
      enabled: true,
      needsApproval: false,
      snapshot: null,
      error: null,
    };
    data.plugins = [...data.plugins, plugin];
  } else if (path.startsWith("/plugins/")) {
    const [, , id, action] = path.split("/");
    if (id && (action === "enable" || action === "disable")) {
      const disabled = new Set(data.disabledPlugins ?? []);
      if (action === "enable") {
        disabled.delete(id);
      } else {
        disabled.add(id);
      }
      data.disabledPlugins = [...disabled];
      data.plugins = data.plugins.map((plugin) =>
        plugin.id === id ? { ...plugin, enabled: action === "enable" } : plugin,
      );
    }
  }

  writeLocalExtensions(data);
  return data;
}

const CATEGORY_ICONS: Record<string, ComponentType<{ className?: string }>> = {
  all: Puzzle,
  themes: Palette,
  languages: Code,
  translations: Languages,
  icons: Shapes,
  editors: FilePen,
  commands: PanelRight,
  machines: Server,
  agents: Bot,
  integrations: Plug,
  games: Gamepad2,
};

const BOT_CATEGORIES = [
  { id: "all", label: "All" },
  { id: "coding", label: "Coding" },
  { id: "ops", label: "Ops" },
  { id: "personal", label: "Personal" },
  { id: "planning", label: "Planning" },
  { id: "releases", label: "Releases" },
  { id: "support", label: "Support" },
];

function extractMascotId(avatar?: string): string {
  if (!avatar) return "A1";
  if (avatar.startsWith("mascot:")) return avatar.slice(7) || "A1";
  if (/^[A-Z][0-9]$/.test(avatar)) return avatar;
  return "A1";
}

function MascotAvatar({
  avatar,
  size = "sm",
  alt = "Bot",
}: {
  avatar?: string;
  size?: "xs" | "sm" | "md" | "lg";
  alt?: string;
}) {
  const id = extractMascotId(avatar);
  const cls =
    size === "lg"
      ? "size-11 rounded-xl"
      : size === "md"
        ? "size-8 rounded-lg"
        : size === "xs"
          ? "size-4 rounded"
          : "size-6 rounded-md";
  return (
    <img
      src={`/bot-mascots/${id}.webp`}
      alt={alt}
      className={`${cls} shrink-0 border border-border/60 bg-muted/40 object-cover`}
      loading="lazy"
    />
  );
}

function toneClass(tone?: PluginWidgetSnapshot["tone"]) {
  if (tone === "danger") return "text-error";
  if (tone === "warning") return "text-warning";
  if (tone === "ok") return "text-success";
  return "text-foreground";
}

function applyThemePreset(preset: ThemePreset | undefined) {
  if (!preset) return;
  if (preset.kind === "builtin") {
    setTheme(preset.id);
    return;
  }
  if (preset.kind === "custom" && preset.colors) {
    const definition: ThemeDefinition = {
      id: preset.id,
      label: preset.name,
      appearance: preset.mode === "light" ? "light" : "dark",
      colors: preset.colors,
      collection: { id: "custom-frontend-themes", label: "Orca & Custom" },
    };
    try {
      if (getThemeDefinition(preset.id)) {
        updateCustomTheme(definition);
      } else {
        installCustomTheme(definition);
      }
    } catch {
      // Storage can be unavailable; still try applying an already-installed theme below.
    }
    if (getThemeDefinition(preset.id)) {
      setTheme(preset.id);
      return;
    }
    setTheme("default");
    return;
  }
  setTheme("default");
  setAppearanceMode(preset.mode === "light" ? "light" : "dark");
}

function apiUrl(path: string): string {
  return resolvePrimaryEnvironmentHttpUrl(path);
}

async function fetchBatterySnapshot(): Promise<PluginWidgetSnapshot | null> {
  for (const url of [T3OS_BATTERY_API, apiUrl("/api/extensions/battery")]) {
    try {
      const res = await fetch(url);
      if (!res.ok) continue;
      const contentType = res.headers.get("content-type") ?? "";
      if (!contentType.includes("application/json")) continue;
      return (await res.json()) as PluginWidgetSnapshot;
    } catch {
      // Try next endpoint.
    }
  }
  return null;
}

async function runBatteryAction(actionId: string): Promise<void> {
  for (const url of [`${T3OS_BATTERY_API}/action`, apiUrl("/api/extensions/battery/action")]) {
    try {
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ actionId }),
      });
      if (res.ok) return;
    } catch {
      // Try next endpoint.
    }
  }
}

async function fetchHostsTelemetry(): Promise<HostsTelemetryMap | null> {
  try {
    const res = await fetch(HOSTS_TELEMETRY_API);
    if (!res.ok) return null;
    const json = (await res.json()) as { hosts?: HostsTelemetryMap };
    return json.hosts ?? null;
  } catch {
    return null;
  }
}

async function fetchBotsFromDaemon(): Promise<ExtensionBot[] | null> {
  try {
    const res = await fetch(LOCAL_BOTS_API);
    if (!res.ok) return null;
    const json = (await res.json()) as { bots?: ExtensionBot[] };
    return Array.isArray(json.bots) ? json.bots : null;
  } catch {
    return null;
  }
}

// null = not probed yet, true = server exposes /api/extensions, false = local-only mode.
let serverExtensionsAvailable: boolean | null = null;
// Only apply the stored custom theme when it changes so polling never overrides a theme
// the user picked from T3's own command palette or Settings → Appearance.
let lastAppliedThemeId: string | null = null;
let sharedExtensionsState: ExtensionsState | null = null;
const extensionsListeners = new Set<(next: ExtensionsState) => void>();
let sharedPollTimer: number | null = null;
let sharedInFlightFetch: Promise<void> | null = null;
let sharedVisibilityAttached = false;

function getInitialSharedExtensionsState(): ExtensionsState {
  if (!sharedExtensionsState) {
    sharedExtensionsState = buildLocalState(readLocalExtensions(), null, null);
  }
  return sharedExtensionsState;
}

function publishSharedExtensionsState(next: ExtensionsState) {
  sharedExtensionsState = next;
  applyBuiltinPluginCss(next.plugins);
  if (next.activeTheme !== lastAppliedThemeId) {
    lastAppliedThemeId = next.activeTheme;
    applyThemePreset(next.themePresets.find((t) => t.id === next.activeTheme));
  }
  for (const listener of extensionsListeners) {
    listener(next);
  }
}

async function publishSharedLocalExtensions(data: LocalExtensionsData) {
  const [battery, hostsTelemetry, daemonBots] = await Promise.all([
    fetchBatterySnapshot(),
    fetchHostsTelemetry(),
    fetchBotsFromDaemon(),
    fetchFactoryQuota(),
  ]);
  const merged: LocalExtensionsData = daemonBots ? { ...data, bots: daemonBots } : data;
  if (daemonBots) {
    writeLocalExtensions(merged);
  }
  publishSharedExtensionsState(buildLocalState(merged, battery, hostsTelemetry));
}

function fetchSharedExtensionsState(): Promise<void> {
  if (sharedInFlightFetch) return sharedInFlightFetch;
  sharedInFlightFetch = (async () => {
    try {
      if (serverExtensionsAvailable !== false) {
        try {
          const res = await fetch(apiUrl("/api/extensions/state"));
          if (res.ok) {
            const data = (await res.json()) as ExtensionsState;
            serverExtensionsAvailable = true;
            publishSharedExtensionsState(data);
            return;
          }
          serverExtensionsAvailable = false;
        } catch {
          serverExtensionsAvailable = false;
        }
      }
      await publishSharedLocalExtensions(readLocalExtensions());
    } finally {
      sharedInFlightFetch = null;
    }
  })();
  return sharedInFlightFetch;
}

function handleSharedVisibilityChange() {
  if (document.visibilityState === "visible" && extensionsListeners.size > 0) {
    void fetchSharedExtensionsState();
  }
}

function handleSharedUpdatedEvent() {
  if (extensionsListeners.size > 0) {
    void fetchSharedExtensionsState();
  }
}

function ensureSharedExtensionsPoller() {
  if (sharedPollTimer === null) {
    void fetchSharedExtensionsState();
    sharedPollTimer = window.setInterval(() => {
      if (document.hidden) return;
      void fetchSharedExtensionsState();
    }, 15000);
  }
  if (!sharedVisibilityAttached) {
    sharedVisibilityAttached = true;
    document.addEventListener("visibilitychange", handleSharedVisibilityChange);
    window.addEventListener("t3:extensions-updated", handleSharedUpdatedEvent);
  }
}

function maybeStopSharedExtensionsPoller() {
  if (extensionsListeners.size > 0) return;
  if (sharedPollTimer !== null) {
    window.clearInterval(sharedPollTimer);
    sharedPollTimer = null;
  }
  if (sharedVisibilityAttached) {
    sharedVisibilityAttached = false;
    document.removeEventListener("visibilitychange", handleSharedVisibilityChange);
    window.removeEventListener("t3:extensions-updated", handleSharedUpdatedEvent);
  }
}

function useExtensionsState() {
  const [state, setState] = useState<ExtensionsState | null>(() =>
    getInitialSharedExtensionsState(),
  );
  const [busyId, setBusyId] = useState<string | null>(null);

  useEffect(() => {
    const listener = (next: ExtensionsState) => setState(next);
    extensionsListeners.add(listener);
    if (sharedExtensionsState) {
      setState(sharedExtensionsState);
    }
    ensureSharedExtensionsPoller();
    return () => {
      extensionsListeners.delete(listener);
      maybeStopSharedExtensionsPoller();
    };
  }, []);

  const fetchState = useCallback(() => fetchSharedExtensionsState(), []);

  const mutate = useCallback(async (url: string, key: string, body?: unknown) => {
    setBusyId(key);
    try {
      if (serverExtensionsAvailable !== false) {
        const init: RequestInit = { method: "POST" };
        if (body) {
          init.headers = { "Content-Type": "application/json" };
          init.body = JSON.stringify(body);
        }
        try {
          const res = await fetch(apiUrl(url), init);
          if (res.ok) {
            const data = (await res.json()) as ExtensionsState;
            serverExtensionsAvailable = true;
            publishSharedExtensionsState(data);
            return;
          }
          serverExtensionsAvailable = false;
        } catch {
          serverExtensionsAvailable = false;
        }
      }
      // Bundled server has no full extensions API: keep the custom UI functional in local-only mode.
      if (
        url === "/api/extensions/battery/action" ||
        url === "/api/extensions/plugins/t3os-battery/action"
      ) {
        const actionId = (body as { actionId?: unknown } | undefined)?.actionId;
        if (typeof actionId === "string") {
          if (!handleBuiltinWidgetAction("t3os-battery", actionId)) {
            await fetch(`${HOSTS_ACTION_API}/t3os-1/action`, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ actionId }),
            }).catch(() => runBatteryAction(actionId));
          }
        }
        await publishSharedLocalExtensions(readLocalExtensions());
      } else if (url.startsWith("/api/extensions/plugins/") && url.endsWith("/action")) {
        const pluginId = url.slice("/api/extensions/plugins/".length, -"/action".length);
        const actionId = (body as { actionId?: unknown } | undefined)?.actionId;
        if (typeof actionId === "string") handleBuiltinWidgetAction(pluginId, actionId);
        await publishSharedLocalExtensions(readLocalExtensions());
      } else if (url.startsWith("/api/extensions/bots")) {
        const suffix = url.slice("/api/extensions/bots".length);
        let synced = false;
        try {
          const init: RequestInit = { method: "POST" };
          if (body) {
            init.headers = { "Content-Type": "application/json" };
            init.body = JSON.stringify(body);
          }
          const res = await fetch(`${LOCAL_BOTS_API}${suffix}`, init);
          if (res.ok) {
            await publishSharedLocalExtensions(readLocalExtensions());
            synced = true;
          }
        } catch {
          // Fall through to localStorage fallback.
        }
        if (!synced) {
          const next = applyLocalMutation(url, body);
          await publishSharedLocalExtensions(next);
        }
      } else {
        if (url === "/api/extensions/theme") lastAppliedThemeId = null;
        const next = applyLocalMutation(url, body);
        await publishSharedLocalExtensions(next);
      }
    } finally {
      setBusyId(null);
    }
  }, []);

  return { state, busyId, fetchState, mutate };
}

/**
 * Floating overlay widgets (like Orca's Pet / Battery Watcher plugin)
 * sitting cleanly on top of the screen, draggable with saved position.
 */

type PetSpecies = "orca" | "cat" | "dog" | "fox" | "duck" | "crab";

interface SidebarPet {
  id: string;
  species: PetSpecies;
  name: string;
  x: number;
  dir: 1 | -1;
}

const PET_CATALOG: Record<PetSpecies, { label: string; color: string; accent: string }> = {
  orca: { label: "Orca", color: "var(--color-zinc-900)", accent: "var(--color-zinc-50)" },
  cat: { label: "Cat", color: "var(--color-amber-500)", accent: "var(--color-amber-100)" },
  dog: { label: "Dog", color: "var(--color-amber-700)", accent: "var(--color-amber-200)" },
  fox: { label: "Fox", color: "var(--color-orange-500)", accent: "var(--color-zinc-50)" },
  duck: { label: "Duck", color: "var(--color-yellow-400)", accent: "var(--color-orange-500)" },
  crab: { label: "Crab", color: "var(--color-rose-500)", accent: "var(--color-rose-200)" },
};

const SIDEBAR_PETS_KEY = "t3:sidebar-pets-v1";

function loadSidebarPets(): SidebarPet[] {
  try {
    const parsed = JSON.parse(window.localStorage.getItem(SIDEBAR_PETS_KEY) ?? "null") as
      | SidebarPet[]
      | null;
    if (Array.isArray(parsed) && parsed.length > 0) return parsed;
  } catch {
    // Ignore storage failures.
  }
  return [{ id: "pet-1", species: "orca", name: "Orca", x: 64, dir: 1 }];
}

function PetSprite({
  species,
  sleeping,
  frame,
}: {
  species: PetSpecies;
  sleeping: boolean;
  frame: number;
}) {
  const { color, accent } = PET_CATALOG[species];
  const legOffset = sleeping ? 0 : frame % 2 === 0 ? 0 : 2;
  if (species === "orca") {
    const tail = sleeping ? 0 : frame % 2 === 0 ? -3 : 3;
    return (
      <svg width="36" height="22" viewBox="0 0 56 34" fill="none">
        <path d={`M8 18 L1 ${11 + tail} L4 18 L1 ${25 + tail} Z`} fill={color} />
        <path d="M26 10 L22 1 L32 9 Z" fill={color} />
        <ellipse cx="30" cy="18" rx="22" ry="11" fill={color} />
        <path d="M16 23 C22 29 40 29 48 22 C41 24 24 24 16 23 Z" fill={accent} />
        <ellipse cx="42" cy="14" rx="4.5" ry="2.4" fill={accent} />
        {sleeping ? (
          <line x1="40.5" y1="14.5" x2="43.5" y2="14.5" stroke={color} strokeWidth="1.5" />
        ) : (
          <circle cx="42.5" cy="14.2" r="1.4" fill={color} />
        )}
      </svg>
    );
  }
  if (species === "crab") {
    return (
      <svg width="30" height="22" viewBox="0 0 40 28" fill="none">
        <ellipse cx="20" cy="17" rx="12" ry="7" fill={color} />
        <circle cx="15" cy="12" r="2.2" fill={accent} />
        <circle cx="25" cy="12" r="2.2" fill={accent} />
        <circle cx="15" cy="12" r="1" fill="var(--color-zinc-900)" />
        <circle cx="25" cy="12" r="1" fill="var(--color-zinc-900)" />
        <path
          d={`M8 15 L3 ${9 - legOffset} L9 11`}
          stroke={color}
          strokeWidth="2.5"
          strokeLinecap="round"
        />
        <path
          d={`M32 15 L37 ${9 - legOffset} L31 11`}
          stroke={color}
          strokeWidth="2.5"
          strokeLinecap="round"
        />
        <line x1="12" y1="23" x2="10" y2={26 - legOffset} stroke={color} strokeWidth="2" />
        <line x1="20" y1="24" x2="20" y2={27 - (2 - legOffset)} stroke={color} strokeWidth="2" />
        <line x1="28" y1="23" x2="30" y2={26 - legOffset} stroke={color} strokeWidth="2" />
      </svg>
    );
  }
  if (species === "duck") {
    return (
      <svg width="30" height="22" viewBox="0 0 40 28" fill="none">
        <ellipse cx="18" cy="18" rx="11" ry="7" fill={color} />
        <circle cx="27" cy="11" r="6" fill={color} />
        <path d="M32 11 L38 12.5 L32 14 Z" fill={accent} />
        {sleeping ? (
          <line x1="26" y1="10" x2="29" y2="10" stroke="var(--color-zinc-900)" strokeWidth="1.4" />
        ) : (
          <circle cx="28" cy="10" r="1.2" fill="var(--color-zinc-900)" />
        )}
        <line x1="15" y1="24" x2="15" y2={27 - legOffset} stroke={accent} strokeWidth="2" />
        <line x1="21" y1="24" x2="21" y2={27 - (2 - legOffset)} stroke={accent} strokeWidth="2" />
      </svg>
    );
  }
  // Cat, Dog, Fox (cute quadruped sprite with ears & wagging tail)
  const earTip = species === "dog" ? 13 : 3;
  return (
    <svg width="32" height="22" viewBox="0 0 44 30" fill="none">
      {/* Wagging tail */}
      <path
        d={`M9 17 Q3 ${10 + legOffset} 6 7`}
        stroke={color}
        strokeWidth="3"
        strokeLinecap="round"
        fill="none"
      />
      {/* Body */}
      <rect x="9" y="13" width="20" height="10" rx="5" fill={color} />
      {/* Head */}
      <circle cx="31" cy="12" r="7" fill={color} />
      {/* Ears */}
      <path d={`M26 7 L24 ${earTip} L29 6 Z`} fill={color} />
      <path d={`M33 6 L37 ${earTip} L36 9 Z`} fill={color} />
      {/* Snout/cheek accent */}
      <ellipse cx="34" cy="14" rx="3.2" ry="2.2" fill={accent} />
      {sleeping ? (
        <line x1="30" y1="11" x2="33" y2="11" stroke="var(--color-zinc-900)" strokeWidth="1.4" />
      ) : (
        <circle cx="32" cy="11" r="1.2" fill="var(--color-zinc-900)" />
      )}
      {/* Legs */}
      <line
        x1="13"
        y1="22"
        x2="13"
        y2={28 - legOffset}
        stroke={color}
        strokeWidth="2.6"
        strokeLinecap="round"
      />
      <line
        x1="18"
        y1="22"
        x2="18"
        y2={28 - (2 - legOffset)}
        stroke={color}
        strokeWidth="2.6"
        strokeLinecap="round"
      />
      <line
        x1="24"
        y1="22"
        x2="24"
        y2={28 - legOffset}
        stroke={color}
        strokeWidth="2.6"
        strokeLinecap="round"
      />
    </svg>
  );
}

/**
 * VS Code Pets-style configurable habitat pane embedded at the bottom of the sidebar.
 */
export const SidebarPetsPane = memo(function SidebarPetsPane() {
  const { state } = useExtensionsState();
  const petEnabled = (state?.plugins ?? []).some((p) => p.id === "orca-pet" && p.enabled);
  const threadShells = useAtomValue(environmentThreadShells.threadShellsAtom);
  const anyWorking = threadShells.some((t) => isThreadWorking(t));
  const [pets, setPets] = useState<SidebarPet[]>(() => loadSidebarPets());
  const [showPicker, setShowPicker] = useState(false);
  const [frame, setFrame] = useState(0);
  const [sleeping, setSleeping] = useState(false);
  const [ballX, setBallX] = useState<number | null>(null);
  const [heartPetId, setHeartPetId] = useState<string | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const idleTicksRef = useRef(0);

  const savePets = (next: SidebarPet[]) => {
    setPets(next);
    try {
      window.localStorage.setItem(SIDEBAR_PETS_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage failures.
    }
  };

  const addPet = (species: PetSpecies) => {
    const id = `pet-${Date.now().toString(36)}`;
    const next: SidebarPet[] = [
      ...pets.slice(-5),
      {
        id,
        species,
        name: PET_CATALOG[species].label,
        x: 24 + Math.floor(Math.random() * 140),
        dir: Math.random() > 0.5 ? 1 : -1,
      },
    ];
    savePets(next);
    setShowPicker(false);
    idleTicksRef.current = 0;
    setSleeping(false);
  };

  const throwBall = () => {
    const width = containerRef.current?.clientWidth ?? 220;
    const target = Math.max(
      24,
      Math.min(width - 28, Math.floor(Math.random() * (width - 40)) + 20),
    );
    setBallX(target);
    idleTicksRef.current = 0;
    setSleeping(false);
    window.setTimeout(() => setBallX(null), 5000);
  };

  useEffect(() => {
    if (!petEnabled) return;
    const id = window.setInterval(() => {
      if (document.hidden || window.innerWidth < 768) return;
      setFrame((f) => (f + 1) % 4);
      if (!anyWorking && ballX === null) {
        idleTicksRef.current += 1;
        if (idleTicksRef.current > 90) {
          setSleeping(true);
          return;
        }
      } else {
        idleTicksRef.current = 0;
      }
      setSleeping(false);
      const maxX = Math.max(120, (containerRef.current?.clientWidth ?? 230) - 42);
      setPets((prev) =>
        prev.map((pet, idx) => {
          const speed = ballX !== null ? 4.2 : anyWorking ? 3.2 : 1.4 + (idx % 2) * 0.4;
          if (ballX !== null) {
            const dx = ballX - pet.x;
            if (Math.abs(dx) < 8) return pet;
            const nextDir: 1 | -1 = dx > 0 ? 1 : -1;
            return { ...pet, x: pet.x + nextDir * speed, dir: nextDir };
          }
          let nextX = pet.x + pet.dir * speed;
          let nextDir = pet.dir;
          if (nextX >= maxX) {
            nextX = maxX;
            nextDir = -1;
          } else if (nextX <= 8) {
            nextX = 8;
            nextDir = 1;
          }
          return { ...pet, x: nextX, dir: nextDir };
        }),
      );
    }, 320);
    return () => window.clearInterval(id);
  }, [anyWorking, ballX, petEnabled]);

  if (!petEnabled) return null;

  return (
    <div className="shrink-0 border-t border-sidebar-border/60 bg-sidebar/80 px-2.5 py-1.5 select-none max-md:hidden">
      <div className="mb-1 flex items-center justify-between text-3xs text-muted-foreground">
        <span className="font-semibold text-foreground/85">
          Pets ({pets.length}){anyWorking ? " · Working" : sleeping ? " · Napping" : ""}
        </span>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={throwBall}
            className="cursor-pointer rounded px-1.5 py-0.5 hover:bg-sidebar-row-hover hover:text-foreground"
            title="Throw ball"
          >
            Ball
          </button>
          <button
            type="button"
            onClick={() => setShowPicker((v) => !v)}
            className="cursor-pointer rounded px-1.5 py-0.5 hover:bg-sidebar-row-hover hover:text-foreground"
            title="Add or change pets"
          >
            + Pet
          </button>
        </div>
      </div>

      {showPicker ? (
        <div className="mb-1.5 flex flex-wrap gap-1 rounded-lg border border-border/60 bg-background/80 p-1.5">
          {(Object.keys(PET_CATALOG) as PetSpecies[]).map((sp) => (
            <button
              key={sp}
              type="button"
              onClick={() => addPet(sp)}
              className="cursor-pointer rounded border border-border/70 px-1.5 py-0.5 text-3xs hover:bg-accent"
            >
              + {PET_CATALOG[sp].label}
            </button>
          ))}
          {pets.length > 1 ? (
            <button
              type="button"
              onClick={() => savePets(pets.slice(0, 1))}
              className="cursor-pointer rounded border border-border/70 px-1.5 py-0.5 text-3xs text-muted-foreground hover:text-error"
            >
              Reset
            </button>
          ) : null}
        </div>
      ) : null}

      <div
        ref={containerRef}
        className="relative h-[66px] w-full overflow-hidden rounded-lg border border-sidebar-border/60 bg-background/40"
      >
        {/* Subtle floor horizon */}
        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-3 bg-muted/50" />
        {ballX !== null ? (
          <span
            className="pointer-events-none absolute bottom-2 size-2.5 rounded-full bg-primary shadow-xs"
            style={{ left: `${ballX}px` }}
          />
        ) : null}
        {pets.map((pet) => {
          const isHeart = heartPetId === pet.id;
          const bob = sleeping ? 1 : isHeart ? -9 : frame % 2 === 0 ? 0 : -2;
          return (
            <button
              key={pet.id}
              type="button"
              onClick={() => {
                idleTicksRef.current = 0;
                setSleeping(false);
                setHeartPetId(pet.id);
                window.setTimeout(() => setHeartPetId(null), 900);
              }}
              title={`${pet.name} (click to pet)`}
              className="absolute bottom-2 cursor-pointer border-0 bg-transparent p-0 outline-none"
              style={{
                left: `${Math.round(pet.x)}px`,
                transform: `translateY(${bob}px)`,
                transition: "transform 110ms ease-out",
              }}
            >
              {isHeart || sleeping || anyWorking ? (
                <span className="pointer-events-none absolute -top-4 left-1/2 -translate-x-1/2 rounded bg-background/90 px-1 text-3xs font-semibold text-foreground">
                  {isHeart ? "♥" : anyWorking ? "⚡" : "zZz"}
                </span>
              ) : null}
              <div style={{ transform: pet.dir === -1 ? "scaleX(-1)" : undefined }}>
                <PetSprite species={pet.species} sleeping={sleeping} frame={frame} />
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
});

const PLUGIN_POSITIONS_KEY = "t3:floating-plugin-positions-v2";

function loadPluginPositions(): Record<string, { x: number; y: number }> {
  try {
    const parsed = JSON.parse(
      window.localStorage.getItem(PLUGIN_POSITIONS_KEY) ?? "null",
    ) as Record<string, { x: number; y: number }> | null;
    if (parsed && typeof parsed === "object") return parsed;
  } catch {
    // Ignore storage failures.
  }
  return {};
}

function defaultPosForIndex(idx: number): { x: number; y: number } {
  const x = typeof window !== "undefined" ? Math.max(24, window.innerWidth - 260) : 900;
  return { x, y: 64 + idx * 108 };
}

export const FloatingPluginWidgets = memo(function FloatingPluginWidgets() {
  const { state, busyId, mutate } = useExtensionsState();
  const [positions, setPositions] = useState<Record<string, { x: number; y: number }>>(() =>
    loadPluginPositions(),
  );
  const dragRef = useRef<{ id: string; dx: number; dy: number } | null>(null);

  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      if (!dragRef.current) return;
      const { id, dx, dy } = dragRef.current;
      const nextX = Math.max(8, Math.min(window.innerWidth - 230, e.clientX - dx));
      const nextY = Math.max(8, Math.min(window.innerHeight - 60, e.clientY - dy));
      setPositions((prev) => ({ ...prev, [id]: { x: nextX, y: nextY } }));
    };
    const onUp = () => {
      if (!dragRef.current) return;
      dragRef.current = null;
      setPositions((cur) => {
        try {
          window.localStorage.setItem(PLUGIN_POSITIONS_KEY, JSON.stringify(cur));
        } catch {
          // Ignore storage failures.
        }
        return cur;
      });
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    };
  }, []);

  const overlayPlugins = (state?.plugins ?? []).filter(
    (p) => p.enabled && !p.needsApproval && p.snapshot,
  );
  if (overlayPlugins.length === 0) return null;

  return (
    <>
      {overlayPlugins.map((plugin, idx) => {
        const pos = positions[plugin.id] ?? defaultPosForIndex(idx);
        return createPortal(
          <div
            key={plugin.id}
            className="fixed z-[80] flex min-w-[215px] items-center gap-2 rounded-xl border border-border/80 bg-background/95 px-2.5 py-2 text-xs shadow-lg select-none max-md:hidden md:bg-background/90 md:backdrop-blur-md"
            style={{ left: `${pos.x}px`, top: `${pos.y}px` }}
          >
            <span
              onPointerDown={(e) => {
                dragRef.current = { id: plugin.id, dx: e.clientX - pos.x, dy: e.clientY - pos.y };
              }}
              className="cursor-grab text-muted-foreground/60 hover:text-muted-foreground active:cursor-grabbing"
              title="Drag to move independently"
            >
              <GripHorizontal className="size-3.5" />
            </span>
            <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-1 truncate font-medium text-foreground">
                  {plugin.icon === "battery" ? (
                    <BatteryCharging className="size-3.5 shrink-0 text-success" />
                  ) : (
                    <Terminal className="size-3.5 shrink-0" />
                  )}
                  {plugin.snapshot!.label}
                </span>
                <span className={`font-semibold tabular-nums ${toneClass(plugin.snapshot!.tone)}`}>
                  {plugin.snapshot!.value}
                </span>
              </div>
              {plugin.snapshot!.detail ? (
                <div className="truncate text-3xs text-muted-foreground">
                  {plugin.snapshot!.detail}
                </div>
              ) : null}
              {plugin.snapshot!.actions && plugin.snapshot!.actions.length > 0 ? (
                <div className="mt-1 flex flex-wrap gap-1">
                  {plugin.snapshot!.actions.map((action) => (
                    <button
                      key={action.id}
                      type="button"
                      disabled={busyId === `${plugin.id}:${action.id}`}
                      onClick={() =>
                        void mutate(
                          `/api/extensions/plugins/${plugin.id}/action`,
                          `${plugin.id}:${action.id}`,
                          { actionId: action.id },
                        )
                      }
                      className="cursor-pointer rounded border border-border bg-muted/60 px-1.5 py-0.5 text-3xs font-medium text-foreground hover:bg-accent disabled:opacity-50"
                    >
                      {action.label}
                    </button>
                  ))}
                </div>
              ) : null}
            </div>
          </div>,
          document.body,
        );
      })}
    </>
  );
});

/**
 * TOP of sidebar: AI Bots ONLY.
 * Clicking New or a bot opens a clean centered DIALOG BOX (not full-screen!).
 */
export const SidebarBots = memo(function SidebarBots() {
  const { state, busyId, fetchState, mutate } = useExtensionsState();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [botCat, setBotCat] = useState("all");
  const [showBotForm, setShowBotForm] = useState(false);
  const [editingBotId, setEditingBotId] = useState<string | null>(null);
  const [botName, setBotName] = useState("");
  const [botAvatar, setBotAvatar] = useState("mascot:B1");
  const [botCategory, setBotCategory] = useState("coding");
  const [botAgent, setBotAgent] = useState("antigravity");
  const [botSchedule, setBotSchedule] = useState("");
  const [botDesc, setBotDesc] = useState("");
  const [botWatches, setBotWatches] = useState("");
  const [botDoes, setBotDoes] = useState("");
  const [botReports, setBotReports] = useState("");
  const [botConnectors, setBotConnectors] = useState<string[]>([]);
  const [botSkills, setBotSkills] = useState<string[]>([]);
  const [botSoul, setBotSoul] = useState("");
  const [botMemory, setBotMemory] = useState("");
  const [selectedTemplate, setSelectedTemplate] = useState<OrcaBotTemplate | null>(null);

  const resetBotForm = () => {
    setEditingBotId(null);
    setSelectedTemplate(null);
    setBotName("");
    setBotAvatar("mascot:B1");
    setBotCategory("coding");
    setBotAgent("antigravity");
    setBotSchedule("");
    setBotDesc("");
    setBotWatches("");
    setBotDoes("");
    setBotReports("");
    setBotConnectors([]);
    setBotSkills([]);
    setBotSoul("");
    setBotMemory("");
    setShowBotForm(false);
  };

  const applyOrcaTemplate = (tpl: OrcaBotTemplate) => {
    setSelectedTemplate(tpl);
    setEditingBotId(null);
    setBotName(tpl.name);
    setBotAvatar(`mascot:${tpl.mascot}`);
    setBotCategory(tpl.category);
    setBotAgent("antigravity");
    setBotSchedule(tpl.schedules[0]?.rrule ?? "");
    setBotDesc(tpl.line);
    setBotWatches(tpl.watches);
    setBotDoes(tpl.does);
    setBotReports(tpl.reports);
    setBotConnectors(tpl.connectors);
    setBotSkills(tpl.skills);
    setBotSoul(
      `# ${tpl.name}\n\n${tpl.firstChat}\n\n## Watches\n${tpl.watches}\n\n## Does\n${tpl.does}\n\n## Reports\n${tpl.reports}\n` +
        (tpl.skills.length ? `\n## Skills\n${tpl.skills.map((s) => `- ${s}`).join("\n")}\n` : ""),
    );
    setBotMemory("# Memory\n\n");
    setShowBotForm(true);
  };

  const openEditBot = (bot: ExtensionBot) => {
    setSelectedTemplate(null);
    setEditingBotId(bot.id);
    setBotName(bot.name);
    setBotAvatar(bot.avatar);
    setBotCategory(bot.category || "coding");
    setBotAgent(bot.agent);
    setBotSchedule(bot.schedule);
    setBotDesc(bot.description);
    setBotWatches(bot.watches || "");
    setBotDoes(bot.does || "");
    setBotReports(bot.reports || "");
    setBotConnectors(bot.connectors || []);
    setBotSkills(bot.skills || []);
    setBotSoul(bot.soul);
    setBotMemory(bot.memory);
    setShowBotForm(true);
    setOpen(true);
  };

  const shuffleMascot = () => {
    const pool = (state?.botMascots ?? ["A1", "B1", "J1"]).filter(
      (id) => `mascot:${id}` !== botAvatar,
    );
    const pick = pool[Math.floor(Math.random() * pool.length)] ?? "A1";
    setBotAvatar(`mascot:${pick}`);
  };

  const saveBot = async () => {
    if (!botName.trim()) return;
    const payload = {
      name: botName.trim(),
      avatar: botAvatar,
      category: botCategory,
      agent: botAgent,
      schedule: botSchedule.trim(),
      description: botDesc.trim(),
      watches: botWatches.trim(),
      does: botDoes.trim(),
      reports: botReports.trim(),
      connectors: botConnectors,
      skills: botSkills,
      plugins: [],
      soul: botSoul,
      memory: botMemory,
    };
    if (editingBotId) {
      await mutate(
        `/api/extensions/bots/${editingBotId}/update`,
        `bot-save-${editingBotId}`,
        payload,
      );
    } else {
      await mutate("/api/extensions/bots", "bot-save-new", payload);
    }
    resetBotForm();
  };

  const startBotChat = async (bot: ExtensionBot) => {
    setOpen(false);
    void navigate({ to: "/plugins", search: { bot: bot.id } as never });
  };

  const bots = state?.bots ?? [];
  const filteredTemplates = (state?.botTemplates ?? []).filter(
    (t) => botCat === "all" || t.category === botCat,
  );

  return (
    <div className="border-b border-sidebar-border/60 px-2.5 pb-2 pt-1.5">
      <div className="mb-1.5 flex items-center justify-between px-0.5">
        <button
          type="button"
          onClick={() => setCollapsed((c) => !c)}
          className="flex items-center gap-1.5 text-xs font-medium text-foreground/90 hover:text-foreground"
        >
          <span>Bots</span>
          {bots.length > 0 ? (
            <span className="rounded-md bg-sidebar-row-active px-1.5 py-0.5 text-3xs font-medium text-muted-foreground">
              {bots.length}
            </span>
          ) : null}
        </button>
        <div className="flex items-center gap-0.5">
          <button
            type="button"
            onClick={() => setCollapsed((c) => !c)}
            className="cursor-pointer rounded p-1 text-muted-foreground hover:bg-sidebar-row-hover hover:text-foreground"
            title={collapsed ? "Expand" : "Collapse"}
          >
            {collapsed ? (
              <ChevronRight className="size-3.5" />
            ) : (
              <ChevronDown className="size-3.5" />
            )}
          </button>
          <button
            type="button"
            onClick={() => {
              setOpen(true);
              void fetchState();
            }}
            className="cursor-pointer rounded p-1 text-muted-foreground hover:bg-sidebar-row-hover hover:text-foreground"
            title="Manage Bots"
          >
            <SlidersHorizontal className="size-3.5" />
          </button>
          <button
            type="button"
            onClick={() => {
              resetBotForm();
              setShowBotForm(false);
              setOpen(true);
              void fetchState();
            }}
            className="cursor-pointer rounded p-1 text-muted-foreground hover:bg-sidebar-row-hover hover:text-foreground"
            title="New Bot"
          >
            <Plus className="size-3.5" />
          </button>
        </div>
      </div>

      {!collapsed ? (
        <div className="flex flex-nowrap gap-2 overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {bots.map((bot) => {
            const working = bot.status === "working";
            const dotClass = working
              ? "bg-warning animate-pulse"
              : bot.status === "error"
                ? "bg-error"
                : !bot.enabled
                  ? "bg-muted-foreground/30"
                  : bot.status === "responded"
                    ? "bg-success"
                    : "bg-success/75";
            const statusTitle = working
              ? "Working (24/7 Runtime)"
              : bot.status === "error"
                ? "Error"
                : !bot.enabled
                  ? "Paused"
                  : bot.status === "responded"
                    ? "Responded"
                    : "Ready";
            return (
              <div
                key={bot.id}
                className="group relative flex w-[62px] shrink-0 flex-col items-center gap-1 text-center"
              >
                <button
                  type="button"
                  onClick={() => void startBotChat(bot)}
                  className="flex w-full cursor-pointer flex-col items-center gap-1 text-center"
                  title={`Chat with ${bot.name} (${statusTitle})`}
                >
                  <div className="relative flex h-12 w-full items-center justify-center rounded-xl border border-sidebar-border/60 bg-sidebar-row-hover/40 transition-colors group-hover:border-primary/40 group-hover:bg-sidebar-row-hover/80">
                    <MascotAvatar avatar={bot.avatar} size="md" alt={bot.name} />
                    <span
                      className={`absolute right-1.5 top-1.5 size-2 rounded-full ring-2 ring-sidebar ${dotClass}`}
                      title={statusTitle}
                    />
                  </div>
                  <span className="w-full truncate text-3xs font-medium text-muted-foreground group-hover:text-foreground">
                    {bot.name}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    openEditBot(bot);
                  }}
                  className="absolute left-1 top-1 hidden cursor-pointer rounded bg-background/85 p-0.5 text-muted-foreground shadow-xs hover:text-foreground group-hover:flex"
                  title={`Edit ${bot.name}`}
                >
                  <Pencil className="size-2.5" />
                </button>
              </div>
            );
          })}
          {bots.length === 0 ? (
            <button
              type="button"
              onClick={() => {
                setOpen(true);
                void fetchState();
              }}
              className="group flex w-[62px] shrink-0 flex-col items-center gap-1 text-center"
            >
              <div className="flex h-12 w-full items-center justify-center rounded-xl border border-dashed border-sidebar-border bg-sidebar-row-hover/20 text-muted-foreground transition-colors group-hover:border-primary/50 group-hover:text-foreground">
                <Plus className="size-4" />
              </div>
              <span className="w-full truncate text-3xs text-muted-foreground group-hover:text-foreground">
                New Bot
              </span>
            </button>
          ) : null}
        </div>
      ) : null}

      {/* Centered Dialog Box for AI Bots: portal to body so it sits above the composer/tiling panes. */}
      {open
        ? createPortal(
            <div
              className="fixed inset-0 z-[200] flex items-center justify-center bg-black/60 p-2 sm:p-4 sm:backdrop-blur-xs"
              onClick={() => setOpen(false)}
            >
              <div
                className="flex max-h-[92dvh] w-full max-w-3xl flex-col overflow-hidden rounded-xl border border-border bg-background shadow-2xl sm:max-h-[85vh]"
                onClick={(e) => e.stopPropagation()}
              >
                <div className="flex items-center justify-between border-b border-border px-4 py-3">
                  <div className="flex items-center gap-2">
                    <Bot className="size-4 text-primary" />
                    <span className="text-sm font-semibold">AI Bots</span>
                    <span className="rounded bg-muted px-1.5 py-0.5 text-3xs text-muted-foreground">
                      {bots.length} active
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        resetBotForm();
                        setShowBotForm(true);
                      }}
                      className="flex items-center gap-1 rounded-md border border-border px-2 py-1 text-2xs font-medium hover:bg-accent"
                    >
                      <Plus className="size-3" />
                      Blank Bot
                    </button>
                    <button
                      type="button"
                      onClick={() => setOpen(false)}
                      className="rounded-md p-1 text-muted-foreground hover:bg-accent hover:text-foreground"
                      aria-label="Close"
                    >
                      <X className="size-4" />
                    </button>
                  </div>
                </div>

                <div className="overflow-y-auto p-4">
                  {showBotForm ? (
                    <div className="mb-4 rounded-xl border border-primary/40 bg-accent/15 p-3.5">
                      <div className="mb-3 flex items-center justify-between">
                        <div className="flex items-center gap-2.5">
                          <MascotAvatar avatar={botAvatar} size="lg" alt={botName || "Bot"} />
                          <div>
                            <div className="text-sm font-semibold text-foreground">
                              {editingBotId
                                ? `Edit ${botName}`
                                : selectedTemplate
                                  ? selectedTemplate.name
                                  : "New AI Bot"}
                            </div>
                            <button
                              type="button"
                              onClick={shuffleMascot}
                              className="mt-0.5 flex items-center gap-1 text-2xs text-muted-foreground hover:text-foreground"
                            >
                              <Shuffle className="size-3" />
                              Shuffle mascot ({extractMascotId(botAvatar)})
                            </button>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={resetBotForm}
                          className="text-xs text-muted-foreground hover:text-foreground"
                        >
                          Cancel
                        </button>
                      </div>

                      <div className="mb-3 flex flex-wrap gap-1.5">
                        {(state?.botMascots ?? []).map((id) => {
                          const selected = extractMascotId(botAvatar) === id;
                          return (
                            <button
                              key={id}
                              type="button"
                              onClick={() => setBotAvatar(`mascot:${id}`)}
                              className={`rounded-lg p-0.5 transition-all ${
                                selected
                                  ? "ring-2 ring-primary ring-offset-1 ring-offset-background"
                                  : "opacity-75 hover:opacity-100"
                              }`}
                              title={`mascot:${id}`}
                            >
                              <img
                                src={`/bot-mascots/${id}.webp`}
                                alt={id}
                                className="size-8 rounded-md object-cover"
                              />
                            </button>
                          );
                        })}
                      </div>

                      <div className="flex flex-col gap-2">
                        <div className="flex flex-wrap gap-2">
                          <input
                            value={botName}
                            onChange={(e) => setBotName(e.target.value)}
                            placeholder="Bot name"
                            className="min-w-[160px] flex-1 rounded-md border border-border bg-background px-2.5 py-1.5 text-xs outline-none focus:border-primary"
                          />
                          <select
                            value={botAgent}
                            onChange={(e) => setBotAgent(e.target.value)}
                            className="rounded-md border border-border bg-background px-2.5 py-1.5 text-xs outline-none focus:border-primary"
                          >
                            <option value="antigravity">Antigravity</option>
                            <option value="claude">Claude Code</option>
                            <option value="codex">Codex</option>
                            <option value="opencode">OpenCode</option>
                          </select>
                          <input
                            value={botSchedule}
                            onChange={(e) => setBotSchedule(e.target.value)}
                            placeholder="cron (e.g. 0 9 * * 1)"
                            className="w-36 rounded-md border border-border bg-background px-2.5 py-1.5 font-mono text-xs outline-none focus:border-primary"
                          />
                        </div>
                        <input
                          value={botDesc}
                          onChange={(e) => setBotDesc(e.target.value)}
                          placeholder="One-line summary"
                          className="rounded-md border border-border bg-background px-2.5 py-1.5 text-xs outline-none focus:border-primary"
                        />
                        {selectedTemplate ? (
                          <div className="grid grid-cols-1 gap-2 rounded-lg border border-border/70 bg-background/60 p-2.5 text-2xs sm:grid-cols-3">
                            <div>
                              <div className="font-semibold text-foreground">Watches</div>
                              <div className="text-muted-foreground">
                                {selectedTemplate.watches}
                              </div>
                            </div>
                            <div>
                              <div className="font-semibold text-foreground">Does</div>
                              <div className="text-muted-foreground">{selectedTemplate.does}</div>
                            </div>
                            <div>
                              <div className="font-semibold text-foreground">Reports</div>
                              <div className="text-muted-foreground">
                                {selectedTemplate.reports}
                              </div>
                            </div>
                          </div>
                        ) : null}
                        <div className="rounded-lg border border-border/70 bg-background/60 p-2.5">
                          <div className="text-2xs font-semibold text-foreground">
                            Connectors (claudexploit@gmail.com)
                          </div>
                          <div className="mb-2 text-3xs text-muted-foreground">
                            Pick which live tools and services this 24/7 bot can use.
                          </div>
                          <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                            {BOT_CONNECTOR_CATALOG.map((conn) => {
                              const active = botConnectors.includes(conn.id);
                              return (
                                <button
                                  key={conn.id}
                                  type="button"
                                  onClick={() =>
                                    setBotConnectors((prev) =>
                                      prev.includes(conn.id)
                                        ? prev.filter((item) => item !== conn.id)
                                        : [...prev, conn.id],
                                    )
                                  }
                                  className={`flex cursor-pointer flex-col items-start rounded-md border px-2 py-1.5 text-left transition-colors ${
                                    active
                                      ? "border-primary bg-primary/10 text-foreground"
                                      : "border-border/60 bg-background text-muted-foreground hover:bg-accent/50"
                                  }`}
                                >
                                  <span className="text-2xs font-medium">{conn.label}</span>
                                  <span className="text-3xs text-muted-foreground">
                                    {conn.caption}
                                  </span>
                                </button>
                              );
                            })}
                          </div>
                        </div>
                        <textarea
                          value={botSoul}
                          onChange={(e) => setBotSoul(e.target.value)}
                          rows={4}
                          placeholder="SOUL.md instructions..."
                          className="rounded-md border border-border bg-background px-2.5 py-1.5 font-mono text-2xs outline-none focus:border-primary"
                        />
                        <textarea
                          value={botMemory}
                          onChange={(e) => setBotMemory(e.target.value)}
                          rows={2}
                          placeholder="MEMORY.md notes..."
                          className="rounded-md border border-border bg-background px-2.5 py-1.5 font-mono text-2xs outline-none focus:border-primary"
                        />
                        <button
                          type="button"
                          disabled={!botName.trim() || busyId?.startsWith("bot-save")}
                          onClick={() => void saveBot()}
                          className="w-fit rounded-md bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground hover:opacity-90 disabled:opacity-50"
                        >
                          {editingBotId ? "Save Changes" : "Create Bot"}
                        </button>
                      </div>
                    </div>
                  ) : null}

                  {bots.length > 0 ? (
                    <div className="mb-4">
                      <div className="mb-2 text-2xs font-semibold uppercase tracking-wider text-muted-foreground">
                        Your Bots
                      </div>
                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                        {bots.map((bot) => (
                          <div key={bot.id} className="rounded-lg border border-border p-3 text-xs">
                            <div className="flex items-start justify-between gap-2">
                              <div className="flex items-start gap-2.5">
                                <MascotAvatar avatar={bot.avatar} size="md" alt={bot.name} />
                                <div>
                                  <div className="font-semibold text-foreground">{bot.name}</div>
                                  <div className="text-3xs text-muted-foreground">{bot.agent}</div>
                                </div>
                              </div>
                              <div className="flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => void startBotChat(bot)}
                                  className="cursor-pointer rounded border border-border p-1 hover:bg-accent"
                                  title={`Chat with ${bot.name}`}
                                >
                                  <MessageSquare className="size-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => openEditBot(bot)}
                                  className="cursor-pointer rounded border border-border p-1 hover:bg-accent"
                                  title={`Edit ${bot.name}`}
                                >
                                  <Pencil className="size-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    void mutate(`/api/extensions/bots/${bot.id}/toggle`, bot.id)
                                  }
                                  className={`rounded border px-2 py-0.5 text-2xs ${bot.enabled ? "border-success/40 text-success" : "border-border text-muted-foreground"}`}
                                >
                                  {bot.enabled ? "On" : "Off"}
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    void mutate(
                                      `/api/extensions/bots/${bot.id}/delete`,
                                      `del-${bot.id}`,
                                    )
                                  }
                                  className="rounded border border-border p-1 hover:text-error"
                                >
                                  <Trash2 className="size-3.5" />
                                </button>
                              </div>
                            </div>
                            {bot.description ? (
                              <p className="mt-1.5 text-2xs text-muted-foreground">
                                {bot.description}
                              </p>
                            ) : null}
                          </div>
                        ))}
                      </div>
                    </div>
                  ) : null}

                  <div className="mb-2 flex flex-wrap gap-1">
                    {BOT_CATEGORIES.map((c) => (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => setBotCat(c.id)}
                        className={`rounded-full border px-2.5 py-0.5 text-2xs font-medium ${
                          botCat === c.id
                            ? "border-primary bg-primary/15 text-foreground"
                            : "border-border text-muted-foreground hover:bg-accent"
                        }`}
                      >
                        {c.label}
                      </button>
                    ))}
                  </div>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    {filteredTemplates.map((tpl) => (
                      <button
                        key={tpl.id}
                        type="button"
                        onClick={() => applyOrcaTemplate(tpl)}
                        className="flex flex-col gap-1.5 rounded-lg border border-border p-3 text-left transition-colors hover:border-primary/50 hover:bg-accent/40"
                      >
                        <div className="flex items-center gap-2.5">
                          <MascotAvatar avatar={`mascot:${tpl.mascot}`} size="md" alt={tpl.name} />
                          <div className="min-w-0">
                            <div className="truncate text-xs font-semibold text-foreground">
                              {tpl.name}
                            </div>
                            <div className="text-3xs capitalize text-muted-foreground">
                              {tpl.category}
                            </div>
                          </div>
                        </div>
                        <p className="line-clamp-2 text-2xs text-muted-foreground">{tpl.line}</p>
                        {tpl.connectors.length > 0 || tpl.skills.length > 0 ? (
                          <div className="flex flex-wrap gap-1">
                            {tpl.connectors.map((c) => (
                              <span
                                key={c}
                                className="rounded bg-muted px-1.5 py-0.5 text-3xs text-muted-foreground"
                              >
                                {c}
                              </span>
                            ))}
                            {tpl.skills.map((s) => (
                              <span
                                key={s}
                                className="rounded border border-border px-1.5 py-0.5 font-mono text-4xs text-muted-foreground"
                              >
                                {s}
                              </span>
                            ))}
                          </div>
                        ) : null}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </div>,
            document.body,
          )
        : null}
    </div>
  );
});

/**
 * REAL native T3 Code utility page (`/_chat/plugins`) rendered inside `<SidebarInset>`
 * beside the sidebar — NOT a dialog box! Triggered from the bottom sidebar utility icon.
 */

interface BotChatMessage {
  id: string;
  role: "user" | "assistant" | "schedule";
  content: string;
  model?: string;
  createdAt: string;
}

interface BotChatPayload {
  bot: ExtensionBot;
  soul: string;
  memory: string;
  messages: BotChatMessage[];
  status: "idle" | "working" | "responded" | "error";
  lastRunAt: string | null;
  lastError: string | null;
  activeModel: string;
}

interface FollowupItem {
  id: string;
  botId: string;
  botName: string;
  topic: "deadlines" | "replies" | "next_steps" | "ideas";
  title: string;
  createdAt: string;
}

const BOT_CONNECTOR_CATALOG = [
  {
    id: "claude-browser",
    label: "Shared Browser",
    caption: "claude.openexplorer.xyz (claudexploit@gmail.com)",
  },
  {
    id: "gmail-calendar",
    label: "Gmail & Calendar",
    caption: "Inbox & deadlines via claudexploit@gmail.com",
  },
  { id: "drive-notes", label: "Drive & Notes", caption: "Google Drive docs & study notes" },
  { id: "github", label: "GitHub", caption: "PRs, issues & CI digests" },
  { id: "web-search", label: "Fast Web Search", caption: "Quick live lookups without a tab" },
  { id: "rss-feeds", label: "RSS & News", caption: "HN, Reddit, YouTube & RSS digests" },
  { id: "docker-uptime", label: "Docker Uptime", caption: "Watches oci-main deployed apps" },
  { id: "telegram-discord", label: "Telegram / Discord", caption: "Alerts & messaging bridge" },
] as const;

const NativeBotChatView = memo(function NativeBotChatView({
  botId,
  onBack,
}: {
  botId: string;
  onBack: () => void;
}) {
  const [data, setData] = useState<BotChatPayload | null>(null);
  const [tab, setTab] = useState<"chat" | "soul" | "memory">("chat");
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [soulDraft, setSoulDraft] = useState("");
  const [memDraft, setMemDraft] = useState("");
  const [savedMsg, setSavedMsg] = useState<string | null>(null);
  const [watchBrowser, setWatchBrowser] = useState(false);
  const [followups, setFollowups] = useState<FollowupItem[]>([]);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  const loadFollowups = useCallback(async () => {
    try {
      const res = await fetch(`${LOCAL_BOTS_API}/followups`);
      if (!res.ok) return;
      const json = (await res.json()) as { today?: FollowupItem[] };
      setFollowups(Array.isArray(json.today) ? json.today.slice(0, 3) : []);
    } catch {
      // Ignore offline daemon.
    }
  }, []);

  const actFollowup = async (id: string, action: "done" | "snooze") => {
    await fetch(`${LOCAL_BOTS_API}/followups/${encodeURIComponent(id)}/${action}`, {
      method: "POST",
    }).catch(() => {});
    await loadFollowups();
  };

  const loadChat = useCallback(async () => {
    try {
      const res = await fetch(`${LOCAL_BOTS_API}/${encodeURIComponent(botId)}/chat`);
      if (!res.ok) return;
      const json = (await res.json()) as BotChatPayload;
      setData(json);
      setSoulDraft((prev) => (prev ? prev : json.soul));
      setMemDraft((prev) => (prev ? prev : json.memory));
    } catch {
      // Daemon offline.
    }
  }, [botId]);

  useEffect(() => {
    setData(null);
    setSoulDraft("");
    setMemDraft("");
    setTab("chat");
    void loadChat();
    void loadFollowups();
  }, [loadChat, loadFollowups]);

  useEffect(() => {
    const ms = data?.status === "working" ? 1500 : 5000;
    const id = window.setInterval(() => {
      void loadChat();
    }, ms);
    return () => window.clearInterval(id);
  }, [data?.status, loadChat]);

  const msgCount = data?.messages.length ?? 0;
  useEffect(() => {
    if (msgCount > 0) bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [msgCount]);

  const sendMessage = async () => {
    const text = input.trim();
    if (!text || sending || data?.status === "working") return;
    setSending(true);
    setInput("");
    try {
      await fetch(`${LOCAL_BOTS_API}/${encodeURIComponent(botId)}/chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: text }),
      });
      await loadChat();
      window.dispatchEvent(new Event("t3:extensions-updated"));
    } finally {
      setSending(false);
    }
  };

  const runNow = async () => {
    if (data?.status === "working") return;
    await fetch(`${LOCAL_BOTS_API}/${encodeURIComponent(botId)}/run`, { method: "POST" });
    await loadChat();
    window.dispatchEvent(new Event("t3:extensions-updated"));
  };

  const clearChat = async () => {
    await fetch(`${LOCAL_BOTS_API}/${encodeURIComponent(botId)}/clear`, { method: "POST" });
    await loadChat();
  };

  const saveSoul = async () => {
    await fetch(`${LOCAL_BOTS_API}/${encodeURIComponent(botId)}/soul`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ content: soulDraft }),
    });
    setSavedMsg("Saved SOUL.md");
    window.setTimeout(() => setSavedMsg(null), 1800);
    await loadChat();
  };

  const saveMemory = async () => {
    await fetch(`${LOCAL_BOTS_API}/${encodeURIComponent(botId)}/memory`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ content: memDraft, append: false }),
    });
    setSavedMsg("Saved MEMORY.md");
    window.setTimeout(() => setSavedMsg(null), 1800);
    await loadChat();
  };

  const bot = data?.bot;
  const working = data?.status === "working";

  return (
    <SidebarInset className="flex h-dvh flex-col overflow-hidden">
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-border/60 px-3 py-2 sm:h-12 sm:flex-nowrap sm:gap-3 sm:px-4 sm:py-0">
        <div className="flex min-w-0 items-center gap-2 sm:gap-2.5">
          <button
            type="button"
            onClick={onBack}
            className="flex min-h-8 cursor-pointer touch-manipulation items-center gap-1.5 rounded-md border border-border px-2.5 py-1 text-xs font-medium text-muted-foreground hover:bg-accent hover:text-foreground sm:min-h-0"
          >
            <ArrowLeft className="size-3.5" />
            Back
          </button>
          {bot ? <MascotAvatar avatar={bot.avatar} size="sm" alt={bot.name} /> : null}
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="truncate text-sm font-semibold">{bot?.name ?? botId}</span>
              <span
                className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-3xs font-medium ${
                  working
                    ? "bg-warning/15 text-warning"
                    : data?.status === "error"
                      ? "bg-error/15 text-error"
                      : "bg-success/15 text-success"
                }`}
              >
                <span
                  className={`size-1.5 rounded-full ${
                    working
                      ? "bg-warning animate-pulse"
                      : data?.status === "error"
                        ? "bg-error"
                        : "bg-success"
                  }`}
                />
                {working ? "Working" : data?.status === "error" ? "Error" : "24/7 Ready"}
              </span>
            </div>
            <div className="truncate text-3xs text-muted-foreground">
              {data?.activeModel ?? "opencode-go/iceman-contributor-free"} · Go ∞ free
              {bot?.intervalMinutes ? ` · Auto every ${bot.intervalMinutes}m` : ""}
            </div>
          </div>
        </div>

        <div className="flex w-full items-center gap-1.5 overflow-x-auto sm:w-auto sm:overflow-visible">
          {(["chat", "soul", "memory"] as const).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setTab(t)}
              className={`shrink-0 cursor-pointer touch-manipulation rounded-md px-2.5 py-1.5 text-xs font-medium uppercase sm:py-1 ${
                tab === t
                  ? "bg-accent text-foreground"
                  : "text-muted-foreground hover:bg-accent/50 hover:text-foreground"
              }`}
            >
              {t === "chat" ? "Chat" : t === "soul" ? "SOUL.md" : "MEMORY.md"}
            </button>
          ))}
          <button
            type="button"
            onClick={() => setWatchBrowser((prev) => !prev)}
            className={`flex shrink-0 cursor-pointer touch-manipulation items-center gap-1 rounded-md border px-2.5 py-1 text-xs font-medium ${
              watchBrowser
                ? "border-primary bg-primary/15 text-foreground"
                : "border-border text-muted-foreground hover:bg-accent hover:text-foreground"
            }`}
            title="Watch live claude.openexplorer.xyz browser side-by-side"
          >
            <PanelRight className="size-3" />
            {watchBrowser ? "Hide Browser" : "Watch Browser"}
          </button>
          <button
            type="button"
            disabled={working}
            onClick={() => void runNow()}
            className="flex shrink-0 cursor-pointer touch-manipulation items-center gap-1 rounded-md border border-border px-2.5 py-1 text-xs font-medium text-foreground hover:bg-accent disabled:opacity-50"
            title="Trigger autonomous routine now"
          >
            <Play className="size-3" />
            Run Now
          </button>
          <button
            type="button"
            onClick={() => void clearChat()}
            className="cursor-pointer rounded-md border border-border px-2 py-1 text-xs text-muted-foreground hover:bg-accent hover:text-foreground"
            title="Clear bot chat"
          >
            Clear
          </button>
        </div>
      </div>

      {tab === "chat" ? (
        <div className="flex min-h-0 flex-1 flex-col overflow-hidden md:flex-row">
          <div
            data-t3-chat-wallpaper-host=""
            className="relative flex min-h-0 flex-1 flex-col overflow-hidden bg-background"
          >
            {followups.length > 0 ? (
              <div className="relative z-10 shrink-0 border-b border-border/50 bg-card/60 px-3 py-2 sm:px-5">
                <div className="mx-auto max-w-3xl">
                  <div className="mb-1 flex items-center justify-between">
                    <span className="text-3xs font-semibold uppercase tracking-wider text-foreground/85">
                      Today Follow-Ups ({followups.length}/3)
                    </span>
                    <span className="text-3xs text-muted-foreground">
                      Gentle check-ins from your bots · 1-tap Done or 4h Snooze
                    </span>
                  </div>
                  <div className="flex flex-col gap-1">
                    {followups.map((fu) => (
                      <div
                        key={fu.id}
                        className="flex items-center justify-between gap-2 rounded-lg border border-border/60 bg-background/80 px-2.5 py-1.5 text-xs"
                      >
                        <span className="min-w-0 truncate text-foreground">
                          <span className="mr-1.5 rounded bg-accent px-1.5 py-0.5 text-3xs uppercase text-muted-foreground">
                            {fu.topic}
                          </span>
                          {fu.title}
                        </span>
                        <div className="flex shrink-0 items-center gap-1">
                          <button
                            type="button"
                            onClick={() => void actFollowup(fu.id, "done")}
                            className="cursor-pointer rounded border border-border px-2 py-0.5 text-3xs text-success hover:bg-accent"
                          >
                            Done
                          </button>
                          <button
                            type="button"
                            onClick={() => void actFollowup(fu.id, "snooze")}
                            className="cursor-pointer rounded border border-border px-2 py-0.5 text-3xs text-muted-foreground hover:bg-accent"
                          >
                            Snooze 4h
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            ) : null}
            <div className="t3-chat-wallpaper" aria-hidden="true">
              <div className="t3-chat-wallpaper-art" />
              <div className="t3-chat-wallpaper-focus-mask" />
            </div>
            <div className="scrollbar-gutter-both min-h-0 flex-1 overflow-y-auto px-3 py-4 sm:px-5 sm:py-6">
              <div className="mx-auto flex max-w-3xl flex-col gap-6">
                {(data?.messages ?? []).length === 0 && bot ? (
                  <div className="my-8 flex flex-col items-center gap-2 text-center">
                    <MascotAvatar avatar={bot.avatar} size="lg" alt={bot.name} />
                    <div className="text-base font-semibold text-foreground">{bot.name}</div>
                    {bot.description ? (
                      <p className="max-w-md text-xs text-muted-foreground">{bot.description}</p>
                    ) : null}
                    <div className="mt-1 flex flex-wrap justify-center gap-1.5 text-3xs text-muted-foreground">
                      <span className="rounded-full border border-border/70 px-2 py-0.5">
                        24/7 VPS Runtime (oci-main)
                      </span>
                      <span className="rounded-full border border-border/70 px-2 py-0.5">
                        {data?.activeModel ?? "opencode-go/iceman-contributor-free"}
                      </span>
                      {bot.intervalMinutes ? (
                        <span className="rounded-full border border-border/70 px-2 py-0.5">
                          Auto routine every {bot.intervalMinutes}m
                        </span>
                      ) : (
                        <span className="rounded-full border border-border/70 px-2 py-0.5">
                          Manual only
                        </span>
                      )}
                    </div>
                  </div>
                ) : null}

                {(data?.messages ?? []).map((msg) =>
                  msg.role === "assistant" ? (
                    <div
                      key={msg.id}
                      className="flex flex-col gap-1.5 rounded-xl border-l-2 bg-card/45 px-3.5 py-2.5"
                      style={bot?.chatColor ? { borderLeftColor: bot.chatColor } : undefined}
                    >
                      <div className="min-w-0 text-sm text-foreground">
                        <ChatMarkdown text={msg.content} cwd={undefined} />
                      </div>
                      <div className="flex items-center gap-2 text-3xs text-muted-foreground">
                        <span>{bot?.name ?? "Bot"}</span>
                        {msg.model ? <span>· {msg.model}</span> : null}
                        <span>· {new Date(msg.createdAt).toLocaleTimeString()}</span>
                      </div>
                    </div>
                  ) : (
                    <div key={msg.id} className="flex justify-end">
                      <div
                        className={`max-w-[82%] rounded-2xl px-4 py-2.5 text-sm leading-relaxed ${
                          msg.role === "schedule"
                            ? "border border-warning/30 bg-warning/10 text-foreground"
                            : "bg-accent/70 text-foreground"
                        }`}
                      >
                        {msg.role === "schedule" ? (
                          <div className="mb-1 text-3xs font-semibold uppercase tracking-wider text-warning">
                            Scheduled Routine
                          </div>
                        ) : null}
                        <div className="whitespace-pre-wrap break-words">{msg.content}</div>
                      </div>
                    </div>
                  ),
                )}

                {working ? (
                  <div className="flex items-center gap-2 text-xs text-muted-foreground">
                    <span className="size-2 rounded-full bg-warning animate-pulse" />
                    <span>
                      {bot?.name ?? "Bot"} is thinking on {data?.activeModel}...
                    </span>
                  </div>
                ) : null}
                <div ref={bottomRef} />
              </div>
            </div>

            <div
              className="shrink-0 px-3 pt-2 sm:px-4"
              style={{ paddingBottom: "max(0.75rem, env(safe-area-inset-bottom))" }}
            >
              <div className="mx-auto max-w-3xl rounded-2xl border border-border/80 bg-card p-2.5 shadow-xs focus-within:border-primary/50">
                <textarea
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !e.shiftKey) {
                      e.preventDefault();
                      void sendMessage();
                    }
                  }}
                  rows={2}
                  placeholder={`Ask ${bot?.name ?? "bot"} anything...`}
                  className="min-h-[42px] w-full resize-none bg-transparent px-2 py-1 text-base text-foreground outline-none placeholder:text-muted-foreground sm:text-sm"
                />
                <div className="mt-1 flex items-center justify-between gap-2 px-1">
                  <span className="truncate text-3xs text-muted-foreground">
                    {data?.activeModel ?? "opencode-go/iceman-contributor-free"} · 24/7 VPS
                  </span>
                  <button
                    type="button"
                    disabled={!input.trim() || sending || working}
                    onClick={() => void sendMessage()}
                    className="flex size-9 shrink-0 cursor-pointer touch-manipulation items-center justify-center rounded-full bg-foreground text-background transition-opacity hover:opacity-90 disabled:opacity-30 sm:size-7"
                    title="Send"
                  >
                    <ArrowUp className="size-4" />
                  </button>
                </div>
              </div>
            </div>
          </div>
          {watchBrowser ? (
            <div className="flex h-72 shrink-0 flex-col border-t border-border/60 bg-card md:h-auto md:w-[46%] md:border-l md:border-t-0">
              <div className="flex items-center justify-between border-b border-border/60 px-3 py-1.5">
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-foreground">
                    Shared Browser · claude.openexplorer.xyz
                  </div>
                  <div className="truncate text-3xs text-muted-foreground">
                    Live view (claudexploit@gmail.com) · type 2FA or click Pause anytime
                  </div>
                </div>
                <a
                  href="https://claude.openexplorer.xyz"
                  target="_blank"
                  rel="noreferrer"
                  className="shrink-0 rounded border border-border px-2 py-0.5 text-3xs text-foreground hover:bg-accent"
                >
                  Open Tab
                </a>
              </div>
              <iframe
                src="https://claude.openexplorer.xyz"
                sandbox="allow-scripts allow-forms allow-popups"
                title="Shared Browser (claude.openexplorer.xyz)"
                className="min-h-0 flex-1 border-0 bg-background"
              />
            </div>
          ) : null}
        </div>
      ) : tab === "soul" ? (
        <div className="flex min-h-0 flex-1 flex-col gap-3 p-4">
          <div className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold">SOUL.md (~/.t3/bots/souls/{botId}.md)</span>
              <div className="flex items-center gap-2">
                {savedMsg ? <span className="text-success">{savedMsg}</span> : null}
                <button
                  type="button"
                  onClick={() => void saveSoul()}
                  className="cursor-pointer rounded-md bg-primary px-3 py-1 text-xs font-medium text-primary-foreground"
                >
                  Save SOUL.md
                </button>
              </div>
            </div>
            <textarea
              value={soulDraft}
              onChange={(e) => setSoulDraft(e.target.value)}
              className="min-h-0 flex-1 rounded-xl border border-border bg-card p-3 font-mono text-xs text-foreground outline-none focus:border-primary"
            />
          </div>
        </div>
      ) : (
        <div className="flex min-h-0 flex-1 flex-col gap-3 p-4">
          <div className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold">MEMORY.md (~/.t3/bots/memory/{botId}.md)</span>
              <div className="flex items-center gap-2">
                {savedMsg ? <span className="text-success">{savedMsg}</span> : null}
                <button
                  type="button"
                  onClick={() => void saveMemory()}
                  className="cursor-pointer rounded-md bg-primary px-3 py-1 text-xs font-medium text-primary-foreground"
                >
                  Save MEMORY.md
                </button>
              </div>
            </div>
            <textarea
              value={memDraft}
              onChange={(e) => setMemDraft(e.target.value)}
              placeholder="Persistent long-term memory for this bot..."
              className="min-h-0 flex-1 rounded-xl border border-border bg-card p-3 font-mono text-xs text-foreground outline-none focus:border-primary"
            />
          </div>
        </div>
      )}
    </SidebarInset>
  );
});

export const PluginsPage = memo(function PluginsPage() {
  const { state, busyId, fetchState, mutate } = useExtensionsState();
  const [section, setSection] = useState<"plugins" | "templates" | "themes">(() => {
    try {
      const hashQuery = window.location.hash.split("?")[1] ?? "";
      const params = new URLSearchParams(window.location.search || hashQuery);
      const tab = params.get("tab");
      if (tab === "themes" || tab === "templates") return tab;
    } catch {
      // Ignore URL parse errors.
    }
    return "plugins";
  });
  const [pluginCat, setPluginCat] = useState("all");
  const [pluginSearch, setPluginSearch] = useState("");
  const [newPluginName, setNewPluginName] = useState("");
  const navigate = useNavigate();
  const navigateToMainApp = useNavigateToMainApp();
  const location = useLocation();
  const locationParams = (() => {
    try {
      const searchStr = location.searchStr || "";
      const hashQuery = location.hash?.split("?")[1] ?? "";
      return new URLSearchParams(searchStr || hashQuery);
    } catch {
      return new URLSearchParams();
    }
  })();
  const activeBotId = locationParams.get("bot");
  const urlTab = locationParams.get("tab");
  useEffect(() => {
    if (urlTab === "themes" || urlTab === "templates" || urlTab === "plugins") {
      setSection(urlTab);
    }
  }, [urlTab]);
  const handleBack = () => {
    if (window.history.length > 1) {
      window.history.back();
      window.setTimeout(() => {
        if (window.location.pathname.startsWith("/plugins")) {
          void navigate({ to: "/" });
        }
      }, 150);
    } else {
      void navigateToMainApp();
      void navigate({ to: "/" });
    }
  };

  const filteredPlugins = (state?.plugins ?? []).filter((p) => {
    const catOk = pluginCat === "all" || p.category === pluginCat;
    const q = pluginSearch.trim().toLowerCase();
    const searchOk =
      !q || p.name.toLowerCase().includes(q) || p.description.toLowerCase().includes(q);
    return catOk && searchOk;
  });

  const createPluginFromTemplate = async (templateId: string) => {
    const name = newPluginName.trim() || `${templateId}-plugin`;
    await mutate("/api/extensions/plugins", `tpl-${templateId}`, { name, template: templateId });
    setNewPluginName("");
    setSection("plugins");
  };

  if (activeBotId) {
    return <NativeBotChatView botId={activeBotId} onBack={handleBack} />;
  }

  return (
    <SidebarInset className="flex h-dvh flex-col overflow-hidden">
      <div className="flex h-12 shrink-0 items-center justify-between gap-3 border-b border-border/60 px-4">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={handleBack}
            className="flex cursor-pointer items-center gap-1.5 rounded-md border border-border px-2.5 py-1 text-xs font-medium text-muted-foreground hover:bg-accent hover:text-foreground"
          >
            <ArrowLeft className="size-3.5" />
            Back
          </button>
          <div className="flex items-center gap-2">
            <Puzzle className="size-4 text-primary" />
            <span className="text-sm font-semibold">Plugins &amp; Themes</span>
          </div>
        </div>
        <button
          type="button"
          onClick={() => void fetchState()}
          className="flex items-center gap-1.5 rounded-md border border-border px-2.5 py-1 text-xs text-muted-foreground hover:bg-accent hover:text-foreground"
        >
          <RefreshCw className="size-3.5" />
          Refresh
        </button>
      </div>

      <div className="flex min-h-0 flex-1 flex-col overflow-hidden md:flex-row">
        {/* Second sidebar on desktop, compact horizontal tab bar on mobile */}
        <nav className="shrink-0 overflow-x-auto border-b border-border/60 p-2 md:w-52 md:overflow-y-auto md:border-b-0 md:border-r md:p-2.5">
          <div className="flex flex-row gap-1 md:flex-col md:gap-0.5">
            {(
              [
                { id: "plugins", label: `Installed (${state?.plugins.length ?? 0})`, icon: Puzzle },
                { id: "templates", label: "Templates (10)", icon: Plus },
                {
                  id: "themes",
                  label: `Themes (${state?.themePresets.length ?? 0})`,
                  icon: Palette,
                },
              ] as const
            ).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setSection(item.id)}
                className={`flex shrink-0 cursor-pointer touch-manipulation items-center gap-2 whitespace-nowrap rounded-md px-2.5 py-1.5 text-left text-xs font-medium ${
                  section === item.id
                    ? "bg-accent text-foreground"
                    : "text-muted-foreground hover:bg-accent/50 hover:text-foreground"
                }`}
              >
                <item.icon className="size-3.5" />
                {item.label}
              </button>
            ))}
          </div>
          {section === "plugins" ? (
            <>
              <div className="mb-1 mt-4 hidden px-2 text-3xs font-semibold uppercase tracking-wider text-muted-foreground md:block">
                Categories
              </div>
              <div className="mt-1.5 flex flex-row gap-1 overflow-x-auto md:mt-0 md:flex-col md:gap-0.5">
                {(state?.pluginCategories ?? []).map((cat) => {
                  const Icon = CATEGORY_ICONS[cat.id] ?? Puzzle;
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => setPluginCat(cat.id)}
                      className={`flex shrink-0 cursor-pointer touch-manipulation items-center gap-2 whitespace-nowrap rounded-md px-2.5 py-1.5 text-left text-xs ${
                        pluginCat === cat.id
                          ? "bg-accent font-medium text-foreground"
                          : "text-muted-foreground hover:bg-accent/50 hover:text-foreground"
                      }`}
                    >
                      <Icon className="size-3.5" />
                      {cat.label}
                    </button>
                  );
                })}
              </div>
            </>
          ) : null}
        </nav>

        <div className="scrollbar-gutter-both flex-1 overflow-y-auto px-6 py-5">
          {section === "plugins" ? (
            <div className="mx-auto max-w-5xl">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
                <p className="text-xs text-muted-foreground">
                  Loaded from{" "}
                  <code className="rounded bg-muted px-1 py-0.5">
                    {state?.pluginsDir ?? "~/.t3/plugins"}
                  </code>
                  . Enabled overlay plugins float on top of the screen.
                </p>
                <input
                  value={pluginSearch}
                  onChange={(e) => setPluginSearch(e.target.value)}
                  placeholder="Search plugins..."
                  className="w-60 rounded-md border border-border bg-background px-3 py-1.5 text-xs outline-none focus:border-primary"
                />
              </div>

              {filteredPlugins.length === 0 ? (
                <div className="rounded-xl border border-dashed border-border p-10 text-center text-xs text-muted-foreground">
                  No plugins in this category yet. Switch to <strong>Templates</strong> to scaffold
                  one.
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                  {filteredPlugins.map((plugin) => {
                    const Icon = CATEGORY_ICONS[plugin.category] ?? Puzzle;
                    return (
                      <div key={plugin.id} className="rounded-xl border border-border p-4 text-xs">
                        <div className="flex items-start justify-between gap-3">
                          <div className="flex min-w-0 items-start gap-3">
                            <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-muted text-foreground">
                              {plugin.icon === "battery" ? (
                                <BatteryCharging className="size-5 text-success" />
                              ) : (
                                <Icon className="size-5" />
                              )}
                            </span>
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-1.5 text-sm font-semibold text-foreground">
                                <span>{plugin.name}</span>
                                <span className="text-2xs font-normal text-muted-foreground">
                                  v{plugin.version}
                                </span>
                              </div>
                              <div className="mt-1 flex flex-wrap gap-1">
                                <span className="rounded bg-muted px-1.5 py-0.5 text-3xs text-muted-foreground">
                                  {plugin.type}
                                </span>
                                <span className="rounded bg-muted px-1.5 py-0.5 font-mono text-3xs text-muted-foreground">
                                  {plugin.fingerprint}
                                </span>
                              </div>
                              <p className="mt-2 text-xs text-muted-foreground">
                                {plugin.description}
                              </p>
                              {plugin.permissions.length > 0 ? (
                                <div className="mt-2 flex flex-wrap gap-1">
                                  {plugin.permissions.map((perm) => (
                                    <span
                                      key={perm}
                                      className="rounded border border-border px-1.5 py-0.5 font-mono text-3xs text-muted-foreground"
                                    >
                                      {perm}
                                    </span>
                                  ))}
                                </div>
                              ) : null}
                              {plugin.snapshot ? (
                                <div className="mt-2 rounded-lg bg-muted/60 px-2.5 py-1.5 text-xs">
                                  <span
                                    className={`font-semibold ${toneClass(plugin.snapshot.tone)}`}
                                  >
                                    {plugin.snapshot.value}
                                  </span>
                                  {plugin.snapshot.detail ? (
                                    <span className="ml-2 text-muted-foreground">
                                      {plugin.snapshot.detail}
                                    </span>
                                  ) : null}
                                </div>
                              ) : null}
                              {plugin.needsApproval ? (
                                <div className="mt-2 flex items-center gap-1 text-2xs text-warning">
                                  <ShieldAlert className="size-3.5" />
                                  Code changed. Approve fingerprint to run.
                                </div>
                              ) : null}
                              {plugin.error ? (
                                <div className="mt-1 text-2xs text-error">{plugin.error}</div>
                              ) : null}
                            </div>
                          </div>
                          <div className="flex shrink-0 flex-col gap-1.5">
                            {plugin.enabled && !plugin.needsApproval ? (
                              <button
                                type="button"
                                onClick={() =>
                                  void mutate(
                                    `/api/extensions/plugins/${plugin.id}/disable`,
                                    plugin.id,
                                  )
                                }
                                className="rounded-md border border-border px-3 py-1 text-xs font-medium hover:bg-accent"
                              >
                                Disable
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() =>
                                  void mutate(
                                    `/api/extensions/plugins/${plugin.id}/enable`,
                                    plugin.id,
                                  )
                                }
                                className="rounded-md bg-primary px-3 py-1 text-xs font-medium text-primary-foreground hover:opacity-90"
                              >
                                {plugin.needsApproval ? "Approve" : "Enable"}
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() =>
                                void mutate(
                                  `/api/extensions/plugins/${plugin.id}/refresh`,
                                  plugin.id,
                                )
                              }
                              className="rounded-md border border-border px-3 py-1 text-xs text-muted-foreground hover:bg-accent hover:text-foreground"
                            >
                              Refresh
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          ) : null}

          {section === "templates" ? (
            <div className="mx-auto max-w-5xl">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                <p className="text-xs text-muted-foreground">
                  All 10 Orca authoring templates. Content-only plugins enable instantly; code
                  plugins require fingerprint approval.
                </p>
                <input
                  value={newPluginName}
                  onChange={(e) => setNewPluginName(e.target.value)}
                  placeholder="Plugin name (optional)"
                  className="w-60 rounded-md border border-border bg-background px-3 py-1.5 text-xs outline-none focus:border-primary"
                />
              </div>
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
                {(state?.pluginTemplates ?? []).map((tpl) => {
                  const Icon = CATEGORY_ICONS[tpl.category] ?? Puzzle;
                  return (
                    <button
                      key={tpl.id}
                      type="button"
                      onClick={() => void createPluginFromTemplate(tpl.id)}
                      disabled={busyId === `tpl-${tpl.id}`}
                      className="flex flex-col gap-2 rounded-xl border border-border p-4 text-left transition-colors hover:border-primary/50 hover:bg-accent/40 disabled:opacity-50"
                    >
                      <div className="flex items-center gap-2.5">
                        <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-muted text-foreground">
                          <Icon className="size-4" />
                        </span>
                        <div>
                          <div className="text-sm font-semibold text-foreground">{tpl.name}</div>
                          <div className="flex items-center gap-1.5 text-3xs text-muted-foreground">
                            <span className="font-mono">{tpl.id}</span>
                            <span>·</span>
                            <span>{tpl.contentOnly ? "content-only" : "code"}</span>
                          </div>
                        </div>
                      </div>
                      <p className="text-xs text-muted-foreground">{tpl.description}</p>
                    </button>
                  );
                })}
              </div>
            </div>
          ) : null}

          {section === "themes" ? (
            <div className="mx-auto max-w-5xl">
              <p className="mb-4 text-xs text-muted-foreground">
                Click any theme to apply it across the app.
              </p>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {(state?.themePresets ?? []).map((preset) => {
                  const active = state?.activeTheme === preset.id;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() =>
                        void mutate("/api/extensions/theme", `theme-${preset.id}`, {
                          themeId: preset.id,
                        })
                      }
                      className={`flex flex-col gap-3 rounded-xl border p-4 text-left transition-all ${
                        active
                          ? "border-primary ring-2 ring-primary/30"
                          : "border-border hover:border-primary/40 hover:bg-accent/30"
                      }`}
                    >
                      <div
                        className="flex h-28 flex-col justify-between rounded-lg border border-border/50 p-3"
                        style={{ backgroundColor: preset.bg, color: preset.fg }}
                      >
                        <div className="flex items-center justify-between">
                          <span className="text-sm font-semibold">{preset.name}</span>
                          <span
                            className="size-4 rounded-full"
                            style={{ backgroundColor: preset.accent }}
                          />
                        </div>
                        <div className="flex gap-1.5">
                          <span
                            className="h-2 w-12 rounded-full opacity-40"
                            style={{ backgroundColor: preset.fg }}
                          />
                          <span
                            className="h-2 w-8 rounded-full"
                            style={{ backgroundColor: preset.accent }}
                          />
                        </div>
                      </div>
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-medium capitalize text-muted-foreground">
                          {preset.mode}
                        </span>
                        {active ? (
                          <span className="flex items-center gap-1 font-medium text-primary">
                            <Check className="size-3.5" />
                            Active
                          </span>
                        ) : (
                          <span className="text-muted-foreground">Apply</span>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          ) : null}
        </div>
      </div>
    </SidebarInset>
  );
});
