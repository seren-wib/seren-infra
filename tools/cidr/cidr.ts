// CIDR overlap check for NFR-13: Pod and Service CIDRs must not overlap
// the home LAN, WSL/Docker and Tailscale ranges.

export const reservedRanges = ["192.168.0.0/16", "172.16.0.0/12", "100.64.0.0/10"];

function parse(cidr: string): { start: number; end: number } {
  const match = /^(\d+)\.(\d+)\.(\d+)\.(\d+)\/(\d+)$/.exec(cidr.trim());
  if (!match) throw new Error(`not an IPv4 CIDR: ${cidr}`);
  const octets = match.slice(1, 5).map(Number);
  const bits = Number(match[5]);
  if (octets.some((o) => o > 255) || bits > 32) throw new Error(`not an IPv4 CIDR: ${cidr}`);
  const address = octets.reduce((acc, o) => acc * 256 + o, 0);
  const size = 2 ** (32 - bits);
  const start = Math.floor(address / size) * size;
  return { start, end: start + size - 1 };
}

export function cidrOverlap(a: string, b: string): boolean {
  const x = parse(a);
  const y = parse(b);
  return x.start <= y.end && y.start <= x.end;
}
