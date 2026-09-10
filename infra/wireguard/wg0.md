# wg0 — the private network the boxes talk over

Three peers and one revocable laptop. Every service that is not the public
website binds to its wg0 address only, so "is it exposed" is answered by the
interface rather than by a firewall rule that somebody might reorder.

| | address | runs |
|---|---|---|
| web | 10.8.0.1 | Caddy, Next, Fastify, the worker |
| db | 10.8.0.2 | Postgres 18, pgbouncer, pgBackRest client |
| store | 10.8.0.3 | MinIO, Caddy for `files.mokawlon.com`, the backup repo |
| laptop | 10.8.0.10 | you, revocably |

Generate a key pair on each box — **never on your laptop and copy them up**,
because a private key that has been on two machines is a key you cannot reason
about:

```bash
umask 077 && wg genkey | tee /etc/wireguard/private.key | wg pubkey > /etc/wireguard/public.key
```

Then `/etc/wireguard/wg0.conf` on each, from `wg0.conf.example`, filling in the
other peers' **public** keys. `AllowedIPs` is a routing table, not an ACL: list
only the single addresses each peer owns, so a compromised store box cannot
claim to be the db box.

The db and store boxes have no public listener at all — `PersistentKeepalive`
is set on them so the tunnel stays up from behind NAT without either needing an
inbound port. Only the web box needs `ListenPort` reachable.

```bash
systemctl enable --now wg-quick@wg0
wg show                      # handshake within seconds, or the keys are crossed
ping -c1 10.8.0.2
```
