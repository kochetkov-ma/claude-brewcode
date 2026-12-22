# SSH Best Practices

All commands are scoped templates, not permission to change a host. Classify the exact command and target with `## Safety Rules` of the deploy-admin agent; remote or shared mutation, trust, config and permission changes and service actions run only as its `## Authorization` allows. Recheck host and preconditions before execution; stop on drift. Use only explicitly named nonsensitive diagnostics; never dump env, private keys, auth files or credential-bearing logs.

## Key Types

| Type | Algorithm | Recommended | Notes |
|------|-----------|-------------|-------|
| ed25519 | EdDSA | **Yes (preferred)** | Fastest, smallest, most secure |
| ed25519-sk / ecdsa-sk | FIDO2 hardware key | Yes, where a key is available | Private key never leaves the token; OpenSSH 8.2+ on both ends |
| ecdsa | ECDSA | Acceptable | NIST curves, some concerns |
| rsa | RSA | Fallback only | Minimum 4096 bits, slow |
| dsa | DSA | **Never** | Removed in OpenSSH 10.0 |

### Key Generation

```bash
# Preferred: ed25519
ssh-keygen -t ed25519 -f ~/.ssh/id_ed25519_SERVERNAME -C "user@purpose"

# Fallback: RSA 4096
ssh-keygen -t rsa -b 4096 -f ~/.ssh/id_rsa_SERVERNAME -C "user@purpose"
```

### Key Naming Convention

| Pattern | Example | Use |
|---------|---------|-----|
| `id_ed25519_{server}` | `id_ed25519_vps-main` | Per-server key |
| `id_ed25519_{purpose}` | `id_ed25519_deploy` | Per-purpose key |
| `id_ed25519_{org}_{env}` | `id_ed25519_acme_prod` | Per-org per-env |

## SSH Config Patterns

### Basic Host Block

```
Host vps-main
    HostName 203.0.113.10
    User deploy
    Port 22
    IdentityFile ~/.ssh/id_ed25519_vps-main
    StrictHostKeyChecking yes
```

### Jump Host (ProxyJump)

```
Host bastion
    HostName bastion.example.com
    User admin
    IdentityFile ~/.ssh/id_ed25519_bastion

Host internal-server
    HostName 10.0.1.50
    User deploy
    ProxyJump bastion
    IdentityFile ~/.ssh/id_ed25519_internal
```

## Server Hardening (sshd_config)

Write a drop-in, never `sshd_config` itself. When `sshd_config` starts with
`Include /etc/ssh/sshd_config.d/*.conf` (Ubuntu 22.04+, Debian 12, RHEL 9), the first value
obtained wins, and cloud-init's `50-cloud-init.conf` can keep `PasswordAuthentication yes`. Use
`/etc/ssh/sshd_config.d/00-hardening.conf` (sorts first), then prove the effective values as root:

```bash
sshd -t && sshd -T | grep -Ei '^(port|permitrootlogin|passwordauthentication|kbdinteractiveauthentication|pubkeyauthentication) '
```

### Essential Settings

| Setting | Value | Why |
|---------|-------|-----|
| `PermitRootLogin` | `no` | Prevent root SSH access |
| `PasswordAuthentication` | `no` | Force key-only auth |
| `KbdInteractiveAuthentication` | `no` | With `UsePAM yes` it can still accept passwords |
| `PubkeyAuthentication` | `yes` | Enable key auth |
| `MaxAuthTries` | `3` | Limit brute force |
| `PermitEmptyPasswords` | `no` | Block empty passwords |
| `X11Forwarding` | `no` | Disable unless needed |
| `AllowTcpForwarding` | `no` | Disable unless needed |
| `UsePAM` | `yes` | System auth integration |

### Restrict Users

```
AllowUsers deploy admin
DenyUsers root
```

With `AllowGroups` as well, a user must match both lists or is locked out.

### Port Change - lockout gate

```
Port 2222
```

Any sshd, port or firewall change is PRIVILEGE (exact approval per command) and passes this 5-step gate
before the old access path closes; never chain the steps into one command:

1. Allow the new path: `ufw allow 2222/tcp`.
2. Validate the config: `sshd -t`.
3. Reload sshd: `systemctl reload ssh` (Debian/Ubuntu unit `ssh`; `sshd` elsewhere). Ubuntu 24.04+
   socket-activates sshd: a `Port`/`ListenAddress` change needs `systemctl daemon-reload && systemctl restart ssh.socket`.
4. Prove a **new**, independent login on the new config (`ssh -p 2222 ...`).
5. Only then deny the old path: `ufw deny 22/tcp`.

An established session is not proof: ufw permits ESTABLISHED connections, so the current shell survives
`ufw deny 22/tcp` and the lockout surfaces at disconnect, unrecoverable. Keep a tested
recovery path (provider console).

## Firewall

| Rule | Why |
|------|-----|
| `ufw allow OpenSSH` (or the custom SSH port) before `ufw enable` | `enable` applies default-deny to new connections at once |
| Bind internal container ports to loopback: `127.0.0.1:5432:5432` | Docker-published ports go through the iptables `DOCKER` chain and bypass ufw: `5432:5432` is public even with `ufw deny 5432` |
| Filter published ports in `DOCKER-USER`, not ufw | The only chain Docker leaves for user rules |

## Compose and reverse proxy

- Compose outside Swarm: limit with `mem_limit` and `cpus`, never `deploy.resources.*`.
- Caddy is the default proxy (automatic Let's Encrypt), Nginx the fallback (`certbot --nginx -d example.com`). Test the
  config before every reload: `caddy validate --config /etc/caddy/Caddyfile`, then `caddy reload --config /etc/caddy/Caddyfile`;
  `nginx -t`, then `systemctl reload nginx`.
- Upload: `scp -o ConnectTimeout=10 -o BatchMode=yes FILE USER@HOST:/path/`.

## ssh-agent

### When to Use Forwarding

| Scenario | Forward? | Why |
|----------|----------|-----|
| Deploy from CI to server | No | Use deploy keys |
| Jump through bastion | No by default | Prefer ProxyJump; forwarding needs a specific justified/approved exception |
| Interactive dev session | Maybe | Convenience vs security |
| Production servers | **Never** | Attack surface: root on any intermediate host can hijack the agent socket |

## known_hosts Management

### Initial Setup — scan, VERIFY, then trust

A key appended straight from `ssh-keyscan` is whatever the network handed back. On an intercepted
network that pins a MITM as trusted forever, for every credential you send afterwards.

```bash
# 1. Scan to a temp file. No 2>/dev/null: a failed scan must be visible.
KH_TMP=$(mktemp)
ssh-keyscan -p PORT HOST > "$KH_TMP"

# 2. Print SHA256 fingerprints and match them out-of-band
ssh-keygen -lf "$KH_TMP"

# 3. Only after a match, append and clean up
umask 077 && cat "$KH_TMP" >> ~/.ssh/known_hosts && rm -f "$KH_TMP"

# Hash known_hosts for privacy
ssh-keygen -H -f ~/.ssh/known_hosts
```

| Out-of-band source | How |
|--------------------|-----|
| Provider console | VPS panel host-key panel / first-boot console output |
| cloud-init log | `ssh-keygen -lf /etc/ssh/ssh_host_ed25519_key.pub` in the serial console |
| Existing trusted path | Same fingerprint seen from a second, already-trusted host |

> No match, no trust: clean up the temporary scan and stop. Never `StrictHostKeyChecking=no`. Changed host keys require independent verification; approval alone does not prove a key authentic.

### Config Option

```
HashKnownHosts yes
StrictHostKeyChecking yes
```

| Setting | Behavior |
|---------|----------|
| `accept-new` | Reject changed keys, but trust the first key unseen: not before the check above |
| `yes` | Reject unknown hosts (most secure) |
| `no` | Accept everything (insecure) |
| `ask` | Interactive prompt (default) |

### Key Rotation

A changed key is a MITM until proven otherwise, so the new key goes through the SAME scan -> fingerprint -> out-of-band match -> append sequence:

```bash
KH_TMP=$(mktemp)
ssh-keyscan -p PORT HOST > "$KH_TMP"
ssh-keygen -lf "$KH_TMP"          # verify independently before approving replacement
ssh-keygen -R HOST                # exact approved trust-store change only; non-22 port: '[HOST]:PORT'
umask 077 && cat "$KH_TMP" >> ~/.ssh/known_hosts && rm -f "$KH_TMP"
```

## File Permissions

| Path | Permission | Numeric |
|------|-----------|---------|
| `~/.ssh/` | `drwx------` | 700 |
| `~/.ssh/config` | `-rw-------` | 600 |
| `~/.ssh/id_*` (private) | `-rw-------` | 600 |
| `~/.ssh/id_*.pub` | `-rw-r--r--` | 644 |
| `~/.ssh/known_hosts` | `-rw-r--r--` | 644 |
| `~/.ssh/authorized_keys` | `-rw-------` | 600 |

### Fix Permissions

```bash
chmod 700 ~/.ssh
find -H ~/.ssh -maxdepth 1 \( -name config -o -name 'id_*' -o -name authorized_keys \) -exec chmod 600 {} +
find -H ~/.ssh -maxdepth 1 \( -name '*.pub' -o -name known_hosts \) -exec chmod 644 {} +
```

## Connection Troubleshooting

| Symptom | Debug Command | Common Fix |
|---------|--------------|------------|
| Permission denied | `ssh -vvv user@host` | Check key permissions, authorized_keys |
| Connection timeout | `ssh -o ConnectTimeout=5 user@host` | Check firewall, port, IP |
| Host key changed | Compare stored/scanned fingerprints | Independently verify the change before approving `ssh-keygen -R host` and installing its replacement |
| Agent forwarding fails | `ssh-add -l` | Add key to agent |
| Too many auth failures | `ssh -o IdentitiesOnly=yes -i key user@host` | Specify exact key |
