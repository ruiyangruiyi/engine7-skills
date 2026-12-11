export function providerHostsFor(address: string): {
  imap: { host: string; port: number }
  smtp: { host: string; port: number; secure: boolean }
} | null
