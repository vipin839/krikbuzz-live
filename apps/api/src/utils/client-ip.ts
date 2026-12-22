/**
 * Some proxies (Azure App Service among them) append the client's source port to X-Forwarded-For
 * ("203.0.113.7:51234"). The port changes on every connection, so per-IP limits keyed on the raw value
 * would never trigger. Strips the port and the IPv6 brackets; anything else is returned unchanged.
 */
export function stripPort(address: string): string {
  const value = address.trim();
  const bracketed = /^\[([^\]]+)\](?::\d+)?$/.exec(value);
  if (bracketed?.[1]) return bracketed[1];
  const ipv4 = /^(\d{1,3}(?:\.\d{1,3}){3}):\d+$/.exec(value);
  return ipv4?.[1] ?? value;
}
