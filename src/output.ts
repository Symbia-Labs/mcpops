/**
 * mcpops Output Formatting
 *
 * ANSI color output with TTY detection.
 */

const isTTY = process.stdout.isTTY ?? false;

const codes: Record<string, string> = {
  reset: "\x1b[0m",
  bold: "\x1b[1m",
  dim: "\x1b[2m",
  red: "\x1b[31m",
  green: "\x1b[32m",
  yellow: "\x1b[33m",
  blue: "\x1b[34m",
  cyan: "\x1b[36m",
  gray: "\x1b[90m",
};

function style(text: string, ...styles: string[]): string {
  if (!isTTY) return text;
  const prefix = styles.map((s) => codes[s] ?? "").join("");
  return `${prefix}${text}${codes.reset}`;
}

export const fmt = {
  bold: (t: string) => style(t, "bold"),
  dim: (t: string) => style(t, "dim"),
  red: (t: string) => style(t, "red"),
  green: (t: string) => style(t, "green"),
  yellow: (t: string) => style(t, "yellow"),
  blue: (t: string) => style(t, "blue"),
  cyan: (t: string) => style(t, "cyan"),
  gray: (t: string) => style(t, "gray"),

  ok: (t: string) => style(t, "green"),
  warn: (t: string) => style(t, "yellow"),
  err: (t: string) => style(t, "red"),

  status: (state: string): string => {
    switch (state) {
      case "connected":
        return style("●", "green") + " connected";
      case "disconnected":
        return style("○", "gray") + " disconnected";
      case "error":
        return style("✖", "red") + " error";
      default:
        return style("?", "yellow") + ` ${state}`;
    }
  },

  header: (t: string): string => style(t, "bold", "cyan"),

  table: (rows: string[][], headers?: string[]): string => {
    const all = headers ? [headers, ...rows] : rows;
    const widths = all[0].map((_, i) =>
      Math.max(...all.map((r) => stripAnsi(r[i] ?? "").length)),
    );

    const lines: string[] = [];
    if (headers) {
      lines.push(
        headers.map((h, i) => style(h.padEnd(widths[i]), "bold")).join("  "),
      );
      lines.push(widths.map((w) => "─".repeat(w)).join("──"));
    }
    for (const row of rows) {
      lines.push(
        row
          .map((cell, i) => {
            const pad = widths[i] - stripAnsi(cell).length;
            return cell + " ".repeat(Math.max(0, pad));
          })
          .join("  "),
      );
    }
    return lines.join("\n");
  },
};

function stripAnsi(str: string): string {
  return str.replace(/\x1b\[[0-9;]*m/g, "");
}
