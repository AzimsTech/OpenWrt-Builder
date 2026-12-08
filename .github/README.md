<div align="center">
    <img height="600" src="screenshot.png" alt="Screenshot">
</div>

# OpenWrt Builder 🚀

![Visitors](https://api.visitorbadge.io/api/visitors?path=https%3A%2F%2Fgithub.com%2FAzimsTech%2FOpenWrt-Builder%2F&label=repository%20visits&countColor=%23263759&style=flat&labelStyle=none)
[![GitHub License](https://img.shields.io/github/license/AzimsTech/OpenWrt-Builder?color=blue)](https://github.com/AzimsTech/OpenWrt-Builder/blob/main/LICENSE)
![OpenWrt](https://img.shields.io/badge/OpenWrt-00B5E2?style=flat&logo=OpenWrt&logoColor=white)
![GitHub Repo stars](https://img.shields.io/github/stars/AzimsTech/OpenWrt-Builder)

Build OpenWrt images using the Image Builder in GitHub Actions online.

> [!WARNING]
> This repository and its releases are **public**. Scripts in `files/etc/uci-defaults/` are baked into the firmware image and published, and workflow inputs are stored in public run metadata. **Never commit or pass real credentials** — root password, Wi-Fi PSK, PPPoE login, private keys, or tokens. Configure sensitive settings on the router *after* flashing instead.

## Features

- 🌐 **Web Interface** - OpenWrt Image Builder frontends via GitHub Pages
- ⚡ **GitHub Actions Build** - Builds and uploads firmware to releases
- 🔧 **Config2UCI** - Convert config files to UCI commands

## Quick Start

1. **Fork this repository** [![GitHub forks][fork-shield]][fork-url]
2. **Enable GitHub Pages** in repository settings
3. **Visit `<username>.github.io/<repo-name>`** to access the builder

## Build Process

1. Web interface triggers GitHub Actions workflow
2. Select from scripts in `/files/etc/uci-defaults/` or input custom ones
3. OpenWrt ImageBuilder downloads and configures
4. Firmware image is compiled and uploaded to GitHub Releases

## SSH Public Key (optional)

The workflow does not inject any credentials. To enable key-based SSH login, add your **public** key directly to the `ssh_pubkey` variable in the selected script under `files/etc/uci-defaults`:

```sh
ssh_pubkey="ssh-ed25519 AAA... you@host"
```

A public key is safe to commit — only the matching private key can log in.

## License

GPL-2.0 - See [COPYING](../COPYING) and [LICENSE](../LICENSE) files.

---

**Live Demo:** [azimstech.github.io/openwrt-builder][demo-url]  
**Issues:** [Report bugs and requests][issues-url]

[fork-shield]:https://img.shields.io/github/forks/AzimsTech/OpenWrt-Builder
[fork-url]:https://github.com/AzimsTech/OpenWrt-Builder/fork
[issues-url]:https://github.com/AzimsTech/OpenWrt-Builder/issues
[repo-url]:https://github.com/AzimsTech/OpenWrt-Builder
[demo-url]:https://azimstech.github.io/openwrt-builder
