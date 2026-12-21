// ============================================
// 1. DATA / API LAYER (Fetching & Formatting)
// ============================================

async function fetchRepo() {
    const siteUrl = window.location.href;
    if (siteUrl.includes('127.0.0.1')) return { owner: 'AzimsTech', repo: 'OpenWrt-Builder', branch: 'main' };

    const urlParts = siteUrl.split('/');
    const owner = urlParts[2].split('.')[0];
    const repo = urlParts[3] || '';
    const branch = 'main';
    return { owner, repo, branch };
}

async function fetchOpenWrtVersions() {
    const response = await fetch('https://downloads.openwrt.org/.versions.json');
    const data = await response.json();

    const filteredVersions = data.versions_list.filter(version => {
        const match = version.match(/^(\d+)\.(\d+)/);
        if (!match) return false;
        return parseInt(match[1], 10) > 23 || (parseInt(match[1], 10) === 23 && parseInt(match[2], 10) >= 5);
    });

    const groups = {};
    filteredVersions.forEach(version => {
        const m = version.match(/^(\d+)\.(\d+)/);
        const groupKey = `${m[1]}.${m[2]}`;
        if (!groups[groupKey]) groups[groupKey] = { finals: [], rcs: [] };
        version.includes('rc') ? groups[groupKey].rcs.push(version) : groups[groupKey].finals.push(version);
    });

    const sortedGroupKeys = Object.keys(groups).sort((a, b) => {
        const [aMaj, aMin] = a.split('.').map(Number);
        const [bMaj, bMin] = b.split('.').map(Number);
        return aMaj !== bMaj ? bMaj - aMaj : bMin - aMin;
    });

    let finalList = ["SNAPSHOT"];
    sortedGroupKeys.forEach(groupKey => {
        const group = groups[groupKey];
        group.finals.sort((a, b) => parseInt((b.match(/\.(\d+)$/) || [0,0])[1]) - parseInt((a.match(/\.(\d+)$/) || [0,0])[1]));
        group.rcs.sort((a, b) => parseInt((b.match(/rc(\d+)/) || [0,0])[1]) - parseInt((a.match(/rc(\d+)/) || [0,0])[1]));

        const primary = group.finals[0] || group.rcs[0];
        finalList.push(primary, `${groupKey}-SNAPSHOT`, ...group.finals.slice(1));
        finalList.push(...(group.finals[0] === primary ? group.rcs : group.rcs.slice(1)));
    });

    return finalList;
}

async function fetchModelsForVersion(version) {
    const url = version === "SNAPSHOT" 
        ? "https://downloads.openwrt.org/snapshots/.overview.json" 
        : `https://downloads.openwrt.org/releases/${version}/.overview.json`;
    
    const response = await fetch(url);
    const data = await response.json();
    
    return data.profiles.map(profile => ({
        id: profile.id,
        target: profile.target,
        title: `${profile.titles[0].vendor} ${profile.titles[0].model}${profile.titles[0].variant ? ' ' + profile.titles[0].variant : ''}`
    }));
}

// Built by scripts/generate-manifest.mjs
async function fetchAvailableScripts() {
    try {
        const response = await fetch("scripts.json", { cache: "no-cache" });
        if (!response.ok) return [];
        const data = await response.json();
        return Array.isArray(data) ? data : [];
    } catch (e) {
        return [];
    }
}

async function fetchBuildInfo(target, version, profileId) {
    const baseUrl = version === "SNAPSHOT" 
        ? `https://downloads.openwrt.org/snapshots/targets/${target}/`
        : `https://downloads.openwrt.org/releases/${version}/targets/${target}/`;

    try {
        setOpenWrtKernel(null); // repopulated from profiles.json below; avoids probing the previous target's kmods dir
        const buildInfoRes = await fetch(baseUrl + "version.buildinfo?cacheBust=" + Date.now(), { cache: 'no-store' });
        if (!buildInfoRes.ok) throw new Error("Build info not found");
        
        const buildinfo = await buildInfoRes.text();
        
        // Format Date and Time
        const dateObj = new Date(buildInfoRes.headers.get('Last-Modified'));
        const lastModified = dateObj.toLocaleString('en-US', { 
            month: 'short', day: 'numeric', year: 'numeric', 
            hour: 'numeric', minute: '2-digit', hour12: true 
        });
        
        const profilesRes = await fetch(baseUrl + "profiles.json");
        const profilesData = await profilesRes.json();

        setOpenWrtKernel(profilesData.linux_kernel);
        setOpenWrtArch(profilesData.arch_packages);

        const rawPkgs = profilesData.profiles[profileId]?.device_packages || [];
        const removals = new Set(rawPkgs.filter(p => p.startsWith('-')).map(p => p.slice(1)));
        const devicePkgs = rawPkgs.filter(p => !p.startsWith('-') ? !removals.has(p) : true).join(" ");
        
        window.devicePkgs = devicePkgs; 
        
        // Package styling with uniform vertical padding to center text
        const packagesHtml = devicePkgs 
            ? devicePkgs.split(' ').map(p => `<span class="text-[11px] text-on-surface-variant py-[2px] px-1.5 rounded-sm border border-outline-variant/10 whitespace-nowrap bg-surface-container-highest/20">${p}</span>`).join('') 
            : `<span class="text-[11px] text-on-surface-variant">none</span>`;

        const fullHash = (buildinfo.trim().match(/-(.+)/) || [])[1] || '';
        const shortHash = fullHash.slice(0, 7);

        return `
            <div class="flex flex-col gap-2 w-full mt-1">
                <div class="flex flex-wrap items-center gap-x-6 gap-y-2">
                    <div class="flex items-center gap-1.5">
                        <span class="material-symbols-outlined text-on-surface-variant text-[16px]">fingerprint</span>
                        <span class="text-on-surface-variant font-label uppercase text-[10px] font-bold tracking-wider">Ver:</span>
                        <a href="https://git.openwrt.org/openwrt/openwrt/log/?id=${fullHash}" target="_blank" class="text-primary font-mono text-[11px] hover:underline transition-colors">${buildinfo.trim()}</a>
                    </div>
                    <div class="flex items-center gap-1.5">
                        <span class="material-symbols-outlined text-on-surface-variant text-[16px]">target</span>
                        <span class="text-on-surface-variant font-label uppercase text-[10px] font-bold tracking-wider">Target:</span>
                        <span class="text-on-surface font-mono text-[11px]">${target}</span>
                    </div>
                    <div class="flex items-center gap-1.5">
                        <span class="material-symbols-outlined text-on-surface-variant text-[16px]">calendar_today</span>
                        <span class="text-on-surface-variant font-label uppercase text-[10px] font-bold tracking-wider">Date:</span>
                        <span class="text-on-surface font-mono text-[11px]">${lastModified}</span>
                    </div>
                    <div class="flex items-center gap-1.5">
                        <span class="text-on-surface-variant inline-flex items-center"><svg viewBox="0 0 16 16" width="16" height="16" fill="currentColor" aria-hidden="true"><path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0016 8c0-4.42-3.58-8-8-8z"/></svg></span>
                        <span class="text-on-surface-variant font-label uppercase text-[10px] font-bold tracking-wider">SHA:</span>
                        <a href="https://github.com/openwrt/openwrt/commits/${fullHash}" target="_blank" rel="noopener" class="text-primary font-mono text-[11px] hover:underline transition-colors">${shortHash}</a>
                    </div>
                </div>

                <div class="flex flex-wrap items-center gap-x-2 gap-y-1.5">
                    <div class="flex items-center gap-1 min-w-max">
                        <span class="material-symbols-outlined text-on-surface-variant text-[16px]">package</span>
                        <span class="text-on-surface-variant font-label uppercase text-[10px] font-bold tracking-wider">Pkgs:</span>
                    </div>
                    ${packagesHtml}
                </div>
            </div>
        `;
    } catch (e) {
        window.devicePkgs = "";
        setOpenWrtKernel(null);
        setOpenWrtArch(null);
        return "<p class='text-sm text-error'>Build info not found!</p>";
    }
}

// Autocomplete package sources:
//  - feeds:      sysupgrade.openwrt.org .../packages/{arch}-index.json (all feeds for an arch)
//  - target repo: downloads.openwrt.org .../targets/{target}/packages/index.json
//                 + .../targets/{target}/kmods/{kernel}/index.json (kmods + target-specific pkgs)
// The target repo is merged in because kmods (e.g. kmod-usb-serial) never appear in the feed index.
let openwrtArch = null;
let openwrtKernel = null;
const feedIndexCache = new Map();
const targetIndexCache = new Map();
const mergedIndexCache = new Map();

function setOpenWrtArch(arch) {
    openwrtArch = arch || null;
    document.dispatchEvent(new CustomEvent("openwrt-arch-changed", { detail: { arch: openwrtArch } }));
}

// profiles.json -> linux_kernel: { version, release, vermagic } -> kmods dir "{version}-{release}-{vermagic}"
function setOpenWrtKernel(kernel) {
    openwrtKernel = (kernel && kernel.version && kernel.release && kernel.vermagic) ? kernel : null;
}

function kmodsDirFromKernel() {
    return openwrtKernel ? `${openwrtKernel.version}-${openwrtKernel.release}-${openwrtKernel.vermagic}` : null;
}

function downloadsBaseUrl(release) {
    return release === "SNAPSHOT"
        ? "https://downloads.openwrt.org/snapshots"
        : `https://downloads.openwrt.org/releases/${encodeURIComponent(release)}`;
}

async function fetchJsonSafe(url) {
    try {
        const res = await fetch(url);
        if (!res.ok) return null;
        const data = await res.json();
        return (data && typeof data === "object" && !Array.isArray(data)) ? data : null;
    } catch (e) { return null; }
}

async function fetchTextSafe(url) {
    try {
        const res = await fetch(url);
        return res.ok ? res.text() : null;
    } catch (e) { return null; }
}

function packagesFromIndexJson(data) {
    if (!data) return null;
    const pkgs = (data.packages && typeof data.packages === "object") ? data.packages : data;
    return Object.keys(pkgs).length ? pkgs : null;
}

function parseOpkgPackages(text) {
    const map = {};
    let name = null;
    for (const line of text.split("\n")) {
        if (line.startsWith("Package: ")) name = line.slice(9).trim();
        else if (line.startsWith("Version: ") && name) { map[name] = line.slice(9).trim(); name = null; }
    }
    return Object.keys(map).length ? map : null;
}

async function loadRepoIndex(baseUrl) {
    const json = packagesFromIndexJson(await fetchJsonSafe(`${baseUrl}/index.json`));
    if (json) return json;
    const text = await fetchTextSafe(`${baseUrl}/Packages`);
    return text ? parseOpkgPackages(text) : null;
}

function fetchFeedIndex(release, arch) {
    if (!release || !arch) return Promise.resolve(null);
    const key = `${release}|${arch}`;
    if (feedIndexCache.has(key)) return feedIndexCache.get(key);

    const path = release === "SNAPSHOT" ? "snapshots" : `releases/${encodeURIComponent(release)}`;
    const promise = fetchJsonSafe(`https://sysupgrade.openwrt.org/json/v1/${path}/packages/${encodeURIComponent(arch)}-index.json`);
    feedIndexCache.set(key, promise);
    return promise;
}

async function fetchTargetIndex(release, target) {
    if (!release || !target) return null;
    const kernelDir = kmodsDirFromKernel();
    const key = `${release}|${target}|${kernelDir || "?"}`;
    if (targetIndexCache.has(key)) return targetIndexCache.get(key);

    const promise = (async () => {
        const base = `${downloadsBaseUrl(release)}/targets/${target}`;
        const merged = {};
        Object.assign(merged, (await loadRepoIndex(`${base}/packages`)) || {});

        // kernel modules live in a versioned subdirectory; resolve it exactly from
        // profiles.json's linux_kernel when available, else use the newest listed kernel
        let kmods = kernelDir ? await loadRepoIndex(`${base}/kmods/${kernelDir}`) : null;
        if (!kmods) {
            const listing = await fetchTextSafe(`${base}/kmods/`);
            const dirs = listing
                ? Array.from(listing.matchAll(/href="([^"\/?]+)\/"/g)).map(m => m[1]).filter(d => /^\d/.test(d))
                : [];
            if (dirs.length) {
                dirs.sort((a, b) => b.localeCompare(a, undefined, { numeric: true }));
                kmods = await loadRepoIndex(`${base}/kmods/${dirs[0]}`);
            }
        }
        Object.assign(merged, kmods || {});
        return Object.keys(merged).length ? merged : null;
    })();
    targetIndexCache.set(key, promise);
    return promise;
}

function fetchPackageIndexes(release, arch, target) {
    const key = `${release}|${arch}|${target}`;
    if (mergedIndexCache.has(key)) return mergedIndexCache.get(key);

    const promise = Promise.all([fetchFeedIndex(release, arch), fetchTargetIndex(release, target)])
        .then(([feed, targetPkgs]) => {
            if (!feed && !targetPkgs) return null;
            return Object.assign({}, feed || {}, targetPkgs || {});
        });
    mergedIndexCache.set(key, promise);
    return promise;
}

function hasPackageIndexes(release, arch, target) {
    return mergedIndexCache.has(`${release}|${arch}|${target}`);
}

// ============================================
// 2. VIEW / UI LAYER (DOM Manipulation)
// ============================================

function renderDropdown(elementId, items, selectedValue = null) {
    const select = document.getElementById(elementId);
    select.innerHTML = elementId === "scriptsInput"
        ? '<option value=""></option><option value="99-custom">custom</option>'
        : "";

    items.forEach(item => {
        const option = document.createElement("option");
        option.value = item;
        option.text = item;
        select.appendChild(option);
    });
    if (selectedValue !== null) select.value = selectedValue;
    if (customSelects[elementId]) rebuildCustomSelect(elementId);
}

function renderModelDatalist(models) {
    const datalist = document.getElementById("modelOptions");
    datalist.innerHTML = "";
    models.forEach(model => {
        const option = document.createElement("option");
        option.value = model.title;
        option.dataset.profile = model.id;
        option.dataset.target = model.target;
        datalist.appendChild(option);
    });
}

// ============================================
// CUSTOM DROPDOWN / COMBOBOX
// ============================================

const customSelects = {};

function initCustomSelect(id) {
    if (customSelects[id]) return;
    const select = document.getElementById(id);
    if (!select) return;

    const wrapper = select.parentElement;
    wrapper.classList.add('relative');
    const existingIcon = wrapper.querySelector(':scope > .material-symbols-outlined');
    if (existingIcon) existingIcon.remove();

    const trigger = document.createElement('button');
    trigger.type = 'button';
    trigger.className = 'w-full bg-surface-container-highest border border-outline-variant/10 rounded-lg h-9 px-3 text-sm text-on-surface text-left flex items-center justify-between gap-2 cursor-pointer focus-ring transition-shadow';
    trigger.innerHTML = '<span class="truncate flex-1"></span><span class="material-symbols-outlined text-on-surface-variant text-xl pointer-events-none">expand_more</span>';

    const menu = document.createElement('ul');
    menu.className = 'custom-dropdown-menu';
    menu.setAttribute('role', 'listbox');

    customSelects[id] = { select, wrapper, trigger, menu };

    menu.addEventListener('mouseover', e => {
        const li = e.target.closest('li');
        if (!li) return;
        menu.querySelectorAll('.highlighted').forEach(h => h.classList.remove('highlighted'));
        li.classList.add('highlighted');
    });

    menu.addEventListener('mousedown', e => {
        const li = e.target.closest('li');
        if (!li) return;
        e.preventDefault();
        select.selectedIndex = parseInt(li.dataset.index);
        select.dispatchEvent(new Event('change', { bubbles: true }));
        closeCustomSelect(id);
    });

    trigger.addEventListener('click', () => {
        menu.classList.contains('open') ? closeCustomSelect(id) : openCustomSelect(id);
    });

    trigger.addEventListener('keydown', e => {
        if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            menu.classList.contains('open') ? closeCustomSelect(id) : openCustomSelect(id);
        } else if (e.key === 'Escape') {
            closeCustomSelect(id);
        } else if (e.key === 'ArrowDown') {
            e.preventDefault();
            menu.classList.contains('open') ? highlightNext(id, 1) : openCustomSelect(id);
        } else if (e.key === 'ArrowUp') {
            e.preventDefault();
            if (menu.classList.contains('open')) highlightNext(id, -1);
        }
    });

    select.addEventListener('change', () => {
        const text = trigger.querySelector('span:first-child');
        const opt = select.options[select.selectedIndex];
        if (text && opt) text.textContent = opt.text;
    });

    document.addEventListener('click', e => {
        if (!wrapper.contains(e.target)) closeCustomSelect(id);
    });

    wrapper.appendChild(menu);
    wrapper.insertBefore(trigger, select);
    select.style.display = 'none';

    rebuildCustomSelect(id);
}

function rebuildCustomSelect(id) {
    const s = customSelects[id];
    if (!s) return;
    const { select, menu, trigger } = s;
    const triggerText = trigger.querySelector('span:first-child');
    menu.innerHTML = '';

    Array.from(select.options).forEach((opt, i) => {
        const li = document.createElement('li');
        li.className = 'custom-dropdown-option';
        li.setAttribute('role', 'option');
        li.dataset.index = i;
        li.textContent = opt.text;
        if (opt.selected) li.classList.add('selected');
        menu.appendChild(li);
    });

    const selected = select.options[select.selectedIndex];
    if (triggerText) triggerText.textContent = selected ? selected.text : '';
}

function openCustomSelect(id) {
    const s = customSelects[id];
    if (!s) return;
    rebuildCustomSelect(id);
    s.menu.classList.add('open');
    const first = s.menu.querySelector('.selected') || s.menu.querySelector('li');
    if (first) first.classList.add('highlighted');
}

function closeCustomSelect(id) {
    const s = customSelects[id];
    if (!s) return;
    s.menu.classList.remove('open');
}

function highlightNext(id, dir) {
    const s = customSelects[id];
    if (!s) return;
    const items = s.menu.querySelectorAll('li');
    if (!items.length) return;
    const cur = s.menu.querySelector('.highlighted');
    const idx = cur ? Array.from(items).indexOf(cur) + dir : (dir > 0 ? 0 : items.length - 1);
    if (idx >= 0 && idx < items.length) {
        items.forEach(l => l.classList.remove('highlighted'));
        items[idx].classList.add('highlighted');
        items[idx].scrollIntoView({ block: 'nearest' });
    }
}

const customComboboxes = {};

function initCustomCombobox(inputId) {
    if (customComboboxes[inputId]) return;
    const input = document.getElementById(inputId);
    if (!input) return;

    const listId = input.getAttribute('list');
    input.removeAttribute('list');

    const wrapper = document.createElement('div');
    wrapper.className = 'relative';
    wrapper.dataset.clearWrap = '1';
    input.parentNode.insertBefore(wrapper, input);
    wrapper.appendChild(input);

    const menu = document.createElement('ul');
    menu.className = 'custom-dropdown-menu';
    menu.setAttribute('role', 'listbox');
    wrapper.appendChild(menu);

    const datalistEl = listId ? document.getElementById(listId) : null;
    const state = { input, wrapper, menu, datalistEl };
    customComboboxes[inputId] = state;

    function filtered() {
        if (!state.datalistEl) return [];
        const val = input.value.toLowerCase().trim();
        if (!val) return [];
        return Array.from(state.datalistEl.options)
            .filter(o => o.value.toLowerCase().includes(val))
            .slice(0, 30);
    }

    function build() {
        menu.innerHTML = '';
        const items = filtered();
        if (!items.length) { menu.classList.remove('open'); return; }

        items.forEach((opt, i) => {
            const li = document.createElement('li');
            li.className = 'custom-dropdown-option';
            li.setAttribute('role', 'option');
            li.dataset.target = opt.dataset.target || '';
            li.dataset.profile = opt.dataset.profile || '';
            li.title = opt.value;

            const text = document.createElement('span');
            text.className = 'option-label';
            const val = input.value.toLowerCase();
            const idx = opt.value.toLowerCase().indexOf(val);
            if (idx !== -1) {
                text.innerHTML = opt.value.slice(0, idx)
                    + '<strong class="match">' + opt.value.slice(idx, idx + val.length) + '</strong>'
                    + opt.value.slice(idx + val.length);
            } else {
                text.textContent = opt.value;
            }
            li.appendChild(text);

            li.addEventListener('mousedown', e => {
                e.preventDefault();
                input.value = opt.value;
                setModelHiddenFields(opt.dataset.target || '', opt.dataset.profile || '');
                input.dispatchEvent(new Event('input', { bubbles: true }));
                menu.classList.remove('open');
            });

            menu.appendChild(li);
        });
        menu.classList.add('open');
    }

    function setModelHiddenFields(target, profile) {
        document.getElementById('targetInput').value = target;
        document.getElementById('profileInput').value = profile;
        if (target && profile) {
            updateBuildInfoDisplay();
        } else {
            document.getElementById('buildInfoContainer').style.display = 'none';
        }
    }

    input.addEventListener('input', () => {
        build();
        const exact = state.datalistEl
            ? Array.from(state.datalistEl.options).find(o => o.value === input.value)
            : null;
        if (!exact) {
            document.getElementById('targetInput').value = '';
            document.getElementById('profileInput').value = '';
            document.getElementById('buildInfoContainer').style.display = 'none';
        }
    });

    input.addEventListener('focus', () => { if (input.value.trim()) build(); });
    input.addEventListener('blur', () => setTimeout(() => menu.classList.remove('open'), 200));

    input.addEventListener('keydown', e => {
        if (e.key === 'ArrowDown') { e.preventDefault(); build(); const f = menu.querySelector('li'); if (f) f.classList.add('highlighted'); }
        else if (e.key === 'ArrowUp') { e.preventDefault(); const h = menu.querySelector('.highlighted'); if (h) { const p = h.previousElementSibling; h.classList.remove('highlighted'); if (p) p.classList.add('highlighted'); } }
        else if (e.key === 'Enter') { e.preventDefault(); const h = menu.querySelector('.highlighted'); if (h) h.click(); }
        else if (e.key === 'Escape') menu.classList.remove('open');
    });

    menu.addEventListener('mouseover', e => {
        const li = e.target.closest('li');
        if (!li) return;
        menu.querySelectorAll('.highlighted').forEach(h => h.classList.remove('highlighted'));
        li.classList.add('highlighted');
    });

    document.addEventListener('click', e => {
        if (!wrapper.contains(e.target)) menu.classList.remove('open');
    });
}

function updateCustomCombobox(inputId) {
    const state = customComboboxes[inputId];
    if (!state) return;
    state.datalistEl = document.getElementById(state.input.getAttribute('list') || 'modelOptions');
}

async function updateBuildInfoDisplay() {
    const modelInput = document.getElementById("modelInput").value;
    const version = document.getElementById("versionInput").value;
    const target = document.getElementById("targetInput").value;
    const profileId = document.getElementById("profileInput").value;
    const buildInfoContainer = document.getElementById("buildInfoContainer");
    const buildInfoEl = document.getElementById("buildInfo");

    if (modelInput && target && profileId) {
        buildInfoContainer.style.display = "flex";
        buildInfoEl.innerHTML = "<p class='text-[11px] text-on-surface-variant italic'>Fetching build info...</p>";
        buildInfoEl.innerHTML = await fetchBuildInfo(target, version, profileId);
    } else {
        buildInfoContainer.style.display = "none";
        buildInfoEl.innerHTML = "";
    }
}

function attachClearButton(el, options = {}) {
    if (!el || el.dataset.clearAttached) return null;
    el.dataset.clearAttached = "1";
    const alignTop = options.align === "top";

    let wrapper = el.parentElement && el.parentElement.dataset.clearWrap === "1" ? el.parentElement : null;
    if (!wrapper) {
        wrapper = document.createElement("div");
        wrapper.dataset.clearWrap = "1";
        wrapper.className = "relative";
        el.parentNode.insertBefore(wrapper, el);
        wrapper.appendChild(el);
        if (el.style.display === "none") {
            wrapper.style.display = "none";
            el.style.display = "";
        }
    }

    const btn = document.createElement("m-button");
    btn.setAttribute("type", "button");
    btn.setAttribute("variant", "text");
    btn.setAttribute("size", "xs");
    btn.setAttribute("shape", "round");
    btn.title = "Clear";
    btn.setAttribute("aria-label", "Clear");
    btn.className = "m-btn-clear absolute right-1.5 " + (alignTop ? "top-1.5" : "top-1/2 -translate-y-1/2");
    btn.innerHTML = '<span class="material-symbols-outlined text-[16px]">close</span>';
    wrapper.appendChild(btn);

    const sync = () => { btn.style.display = el.value ? "inline-flex" : "none"; };
    el.addEventListener("input", sync);
    el.addEventListener("change", sync);
    el.addEventListener("focusin", sync);
    wrapper.addEventListener("mouseenter", sync);

    btn.addEventListener("mousedown", e => e.preventDefault());
    btn.addEventListener("click", e => {
        e.preventDefault();
        e.stopPropagation();
        el.value = "";
        el.dispatchEvent(new Event("input", { bubbles: true }));
        el.dispatchEvent(new Event("change", { bubbles: true }));
        sync();
        el.focus();
    });
    sync();
    return wrapper;
}

function initTokenInput(id, options = {}) {
    const autocomplete = !!options.autocomplete;
    const el = document.getElementById(id);
    if (!el || el.dataset.tokenized) return;
    el.dataset.tokenized = "1";

    const box = document.createElement("div");
    box.className = "flex-1 w-full bg-surface-container-highest border border-outline-variant/10 rounded-lg p-2 text-sm text-on-surface min-h-[64px] flex flex-wrap gap-1.5 cursor-text focus-ring transition-shadow";
    box.style.alignItems = "center";
    box.style.alignContent = "flex-start";
    box.classList.add("relative");
    box.style.paddingRight = "1.75rem";
    box.title = el.title || "";
    const input = document.createElement("input");
    input.type = "text";
    input.className = "flex-1 min-w-[90px] h-5 bg-transparent outline-none border-none text-sm text-on-surface placeholder:text-outline";
    input.style.alignSelf = "center";
    input.placeholder = el.placeholder || "";
    const originalPlaceholder = input.placeholder;
    input.setAttribute("autocomplete", "off");
    input.setAttribute("spellcheck", "false");
    box.appendChild(input);

    const menu = document.createElement("ul");
    let closeTimer = null;
    if (autocomplete) {
        menu.className = "custom-dropdown-menu";
        menu.setAttribute("role", "listbox");
        menu.style.top = "100%";
        box.appendChild(menu);
    }
    el.parentNode.insertBefore(box, el);
    el.style.display = "none";
    el.tabIndex = -1;

    const clearBtn = document.createElement("m-button");
    clearBtn.setAttribute("type", "button");
    clearBtn.setAttribute("variant", "text");
    clearBtn.setAttribute("size", "xs");
    clearBtn.setAttribute("shape", "round");
    clearBtn.title = "Clear";
    clearBtn.setAttribute("aria-label", "Clear");
    clearBtn.className = "m-btn-clear absolute right-1.5 top-1.5";
    clearBtn.innerHTML = '<span class="material-symbols-outlined text-[16px]">close</span>';
    clearBtn.addEventListener("mousedown", e => e.preventDefault());
    clearBtn.addEventListener("click", e => {
        e.stopPropagation();
        backing = "";
        input.value = "";
        sync();
        input.focus();
    });
    box.appendChild(clearBtn);

    const protoDesc = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), "value");
    const uniqueTokens = text => {
        const seen = new Set();
        return String(text ?? "").split(/\s+/).filter(token => {
            if (!token || seen.has(token)) return false;
            seen.add(token);
            return true;
        });
    };
    let backing = uniqueTokens(protoDesc.get.call(el)).join(" ");

    const tokens = () => backing.split(/\s+/).filter(Boolean);
    const chipsLabel = options.label || "Selected items";
    let chipsHost = null;

    function tintExcludedChips(host) {
        const root = host.shadowRoot;
        if (!root) return;
        root.querySelectorAll(".mtrl-chip").forEach(chipEl => {
            if (!(chipEl.dataset.value || "").startsWith("-")) return;
            chipEl.style.setProperty("--mtrl-chip-label-color", "rgb(var(--error))");
            chipEl.style.setProperty("--mtrl-chip-trailing-color", "rgb(var(--error))");
            chipEl.style.setProperty("--token-chip-fill", "rgb(var(--error) / 0.10)");
            chipEl.style.setProperty("--token-chip-outline", "rgb(var(--error) / 0.45)");
        });
    }

    function render() {
        if (chipsHost) {
            chipsHost.remove();
            chipsHost = null;
        }
        const list = tokens();
        const hasTokens = list.length > 0;
        input.placeholder = hasTokens ? "" : originalPlaceholder;
        if (hasTokens) {
            chipsHost = document.createElement("m-chips");
            chipsHost.className = "token-chips";
            chipsHost.setAttribute("aria-label", chipsLabel);
            list.forEach(token => {
                const chip = document.createElement("m-chip");
                chip.setAttribute("variant", "input");
                chip.setAttribute("selectable", "false");
                chip.setAttribute("value", token);
                chip.setAttribute("remove-label", `Remove ${token}`);
                chip.textContent = token;
                chipsHost.appendChild(chip);
            });
            chipsHost.addEventListener("remove", e => {
                const token = e.detail?.chipValue;
                if (token === undefined) return;
                removeToken(token);
                input.focus();
            });
            box.insertBefore(chipsHost, input);
            tintExcludedChips(chipsHost);
        }
        clearBtn.style.display = hasTokens ? "inline-flex" : "none";
    }

    function sync(dispatch = true) {
        backing = tokens().join(" ");
        render();
        if (dispatch) el.dispatchEvent(new Event("input", { bubbles: true }));
    }

    function addTokens(text) {
        const next = new Set(tokens());
        const parts = String(text).split(/\s+/).filter(token => {
            if (!token || next.has(token)) return false;
            next.add(token);
            return true;
        });
        if (!parts.length) return;
        backing = [...next].join(" ");
        sync();
    }

    function removeToken(token) {
        backing = tokens().filter(t => t !== token).join(" ");
        render();
        el.dispatchEvent(new Event("input", { bubbles: true }));
    }

    function pkgIndexParams() {
        const release = document.getElementById("versionInput").value;
        const target = document.getElementById("targetInput").value;
        if (!release || !openwrtArch || !target) return null;
        return { release, arch: openwrtArch, target, key: `${release}|${openwrtArch}|${target}` };
    }

    function closeMenu() {
        if (!autocomplete) return;
        menu.classList.remove("open");
        menu.innerHTML = "";
    }

    function showLoadingMenu() {
        menu.innerHTML = "";
        const li = document.createElement("li");
        li.className = "custom-dropdown-option";
        li.dataset.loading = "1";
        li.style.cursor = "default";
        li.style.fontSize = "11px";
        li.style.color = "rgb(var(--outline))";
        li.textContent = "Loading package index…";
        menu.appendChild(li);
        menu.classList.add("open");
    }

    function matchNode(token, needle) {
        const idx = token.toLowerCase().indexOf(needle);
        if (idx === -1) return document.createTextNode(token);
        const frag = document.createDocumentFragment();
        frag.appendChild(document.createTextNode(token.slice(0, idx)));
        const strong = document.createElement("strong");
        strong.className = "match";
        strong.textContent = token.slice(idx, idx + needle.length);
        frag.appendChild(strong);
        frag.appendChild(document.createTextNode(token.slice(idx + needle.length)));
        return frag;
    }

    function renderMenu(index, query) {
        const needle = query.toLowerCase().replace(/^-/, "");
        if (!needle) { closeMenu(); return; }
        const prefix = query.startsWith("-");
        const taken = new Set(tokens());
        const candidates = [];

        for (const name of Object.keys(index)) {
            const token = prefix ? "-" + name : name;
            if (taken.has(token)) continue;
            const n = name.toLowerCase();
            const rank = n === needle ? 0 : n.startsWith(needle) ? 1 : n.includes(needle) ? 2 : -1;
            if (rank !== -1) candidates.push({ name, token, rank });
        }
        candidates.sort((a, b) => a.rank - b.rank);
        const picks = candidates.slice(0, 30);
        if (!picks.length) { closeMenu(); return; }

        menu.innerHTML = "";
        picks.forEach(({ name, token }) => {
            const li = document.createElement("li");
            li.className = "custom-dropdown-option";
            li.setAttribute("role", "option");
            li.dataset.token = token;
            li.title = token;

            const text = document.createElement("span");
            text.className = "option-label";
            text.appendChild(matchNode(token, query.toLowerCase()));
            li.appendChild(text);

            const version = document.createElement("span");
            version.className = "option-meta text-[11px] font-mono text-on-surface-variant";
            version.textContent = index[name] || "";
            li.appendChild(version);

            menu.appendChild(li);
        });
        menu.classList.add("open");
        setHighlight(0);
    }

    function menuItems() {
        return Array.from(menu.querySelectorAll("li:not([data-loading])"));
    }

    function setHighlight(i) {
        const items = menuItems();
        if (!items.length) return;
        const idx = Math.max(0, Math.min(items.length - 1, i));
        items.forEach((li, j) => li.classList.toggle("highlighted", j === idx));
        items[idx].scrollIntoView({ block: "nearest" });
    }

    function moveHighlight(dir) {
        const items = menuItems();
        if (!items.length) return;
        const current = items.findIndex(li => li.classList.contains("highlighted"));
        setHighlight(current === -1 ? (dir > 0 ? 0 : items.length - 1) : current + dir);
    }

    function highlightedToken() {
        const items = menuItems();
        const li = items.find(li => li.classList.contains("highlighted"));
        return li ? li.dataset.token : null;
    }

    function chooseToken(token) {
        if (!token) return;
        addTokens(token);
        input.value = "";
        closeMenu();
        input.focus();
    }

    function updateSuggestions() {
        if (!autocomplete) return;
        if (closeTimer) { clearTimeout(closeTimer); closeTimer = null; }
        const query = input.value;
        const params = pkgIndexParams();
        if (!query.trim() || !params) { closeMenu(); return; }
        if (!hasPackageIndexes(params.release, params.arch, params.target)) showLoadingMenu();

        fetchPackageIndexes(params.release, params.arch, params.target).then(index => {
            if (input.value !== query) return;
            const current = pkgIndexParams();
            if (!current || current.key !== params.key || !index) { closeMenu(); return; }
            renderMenu(index, query);
        });
    }

    Object.defineProperty(el, "value", {
        get() { return backing; },
        set(v) { backing = uniqueTokens(v).join(" "); render(); },
        configurable: true
    });

    input.addEventListener("input", () => {
        if (input.value.includes(" ")) {
            addTokens(input.value);
            input.value = "";
            closeMenu();
        } else if (autocomplete) {
            updateSuggestions();
        }
    });
    input.addEventListener("keydown", e => {
        if (e.isComposing) return;
        const open = autocomplete && menu.classList.contains("open");
        if (autocomplete && (e.key === "ArrowDown" || e.key === "ArrowUp")) {
            e.preventDefault();
            if (open) moveHighlight(e.key === "ArrowDown" ? 1 : -1);
            else updateSuggestions();
            return;
        }
        if (open && e.key === "Escape") {
            e.preventDefault();
            closeMenu();
            return;
        }
        if (e.key === "Enter" || e.key === "Tab" || e.key === " ") {
            if (open && (e.key === "Enter" || e.key === "Tab")) {
                const token = highlightedToken();
                if (token) {
                    e.preventDefault();
                    chooseToken(token);
                    return;
                }
            }
            if (e.key === "Tab") { closeMenu(); return; }
            e.preventDefault();
            if (input.value.trim()) { addTokens(input.value); input.value = ""; }
            closeMenu();
        } else if (e.key === "Backspace" && !input.value && tokens().length) {
            const list = tokens();
            list.pop();
            backing = list.join(" ");
            sync();
            closeMenu();
        }
    });
    input.addEventListener("paste", e => {
        e.preventDefault();
        addTokens((e.clipboardData || window.clipboardData).getData("text"));
    });
    input.addEventListener("blur", () => {
        if (input.value.trim()) { addTokens(input.value); input.value = ""; }
        if (autocomplete) closeTimer = setTimeout(closeMenu, 200);
    });
    if (autocomplete) {
        input.addEventListener("focus", () => { if (input.value.trim()) updateSuggestions(); });
        // arch arrives async (profiles.json); refresh if the user is mid-typing in this field
        document.addEventListener("openwrt-arch-changed", () => {
            if (document.activeElement === input && input.value.trim()) updateSuggestions();
        });
        menu.addEventListener("mouseover", e => {
            const li = e.target.closest("li");
            if (!li || li.dataset.loading) return;
            const items = menuItems();
            setHighlight(items.indexOf(li));
        });
        menu.addEventListener("mousedown", e => {
            const li = e.target.closest("li");
            if (!li) return;
            e.preventDefault();
            if (li.dataset.loading) return;
            chooseToken(li.dataset.token);
        });
        document.addEventListener("click", e => {
            if (!box.contains(e.target)) closeMenu();
        });
    }
    box.addEventListener("mousedown", e => {
        if (e.target === box) { e.preventDefault(); input.focus(); }
    });

    render();
}

// ============================================
// 3. STATE / URL SHARING
// ============================================

const formFields = ['modelInput', 'versionInput', 'profileInput', 'targetInput', 'packagesInput', 'disabled_servicesInput', 'scriptsInput', 'customScriptInput'];

const shareParams = {
    version: 'versionInput',
    profile: 'profileInput',
    packages: 'packagesInput',
    disabled_services: 'disabled_servicesInput',
    scripts: 'scriptsInput'
};

async function compressToBase64Url(text) {
    const bytes = new TextEncoder().encode(text);
    const stream = new Blob([bytes]).stream().pipeThrough(new CompressionStream('deflate-raw'));
    const buf = new Uint8Array(await new Response(stream).arrayBuffer());
    let bin = '';
    for (let i = 0; i < buf.length; i += 0x8000) {
        bin += String.fromCharCode.apply(null, buf.subarray(i, i + 0x8000));
    }
    return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

async function decompressFromBase64Url(str) {
    let b64 = str.replace(/-/g, '+').replace(/_/g, '/');
    while (b64.length % 4) b64 += '=';
    const bytes = Uint8Array.from(atob(b64), c => c.charCodeAt(0));
    const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
    return await new Response(stream).text();
}

async function loadFromURL() {
    const params = new URLSearchParams(window.location.search);
    if (![...params.keys()].length && !window.location.hash) return;

    for (const [key, id] of Object.entries(shareParams)) {
        const value = params.get(key);
        if (value !== null) {
            const el = document.getElementById(id);
            if (el) el.value = value;
        }
    }

    if (params.has('profile')) {
        document.getElementById('modelInput').value = '';
    }

    const scriptsVal = document.getElementById('scriptsInput').value;
    setCustomScriptVisible(scriptsVal === '99-custom');

    if (scriptsVal === '99-custom') {
        const script = new URLSearchParams(window.location.hash.slice(1)).get('script');
        if (script) {
            try {
                document.getElementById('customScriptInput').value = await decompressFromBase64Url(script);
            } catch (e) {
                console.error('Failed to decode script from link', e);
            }
        }
    }
}

async function buildShareURL() {
    const params = new URLSearchParams();
    for (const [key, id] of Object.entries(shareParams)) {
        const el = document.getElementById(id);
        if (el && el.value.trim()) params.set(key, el.value.trim());
    }
    let url = `${window.location.origin}${window.location.pathname}`;
    const query = params.toString();
    if (query) url += `?${query}`;
    const scriptsVal = document.getElementById('scriptsInput').value;
    const script = document.getElementById('customScriptInput').value;
    if (scriptsVal === '99-custom' && script.trim()) {
        url += `#script=${await compressToBase64Url(script)}`;
    }
    return url;
}

async function generateShareURL() {
    const shareURL = await buildShareURL();
    const urlContainer = document.getElementById('shareURL');
    urlContainer.textContent = shareURL;
    urlContainer.style.display = 'block';
    document.getElementById('copyBtn').style.display = 'flex';
    window.currentShareURL = shareURL;
}

function copyShareURL() {
    navigator.clipboard.writeText(window.currentShareURL);
    const btn = document.getElementById('copyBtn');
    
    // 1. Show Copied State
    // We intentionally wrap 'Copied!' in a standard span so it stays visible on mobile, 
    // causing the circle to temporarily expand into a pill shape to show success.
    btn.innerHTML = `<span class="material-symbols-outlined text-[18px]">check</span> <span>Copied!</span>`;
    
    setTimeout(() => {
        // 2. Revert to Default State
        // We put the "hidden sm:inline" classes back on the text! 
        // This makes the text instantly disappear on mobile, allowing the button 
        // to naturally shrink back down into a perfect 48x48 circle.
        btn.innerHTML = `<span class="material-symbols-outlined text-[18px]">content_copy</span> <span class="hidden sm:inline">Copy URL</span>`;
    }, 2000);
}

function saveToLocalStorage() {
    const state = {};
    for (const field of formFields) {
        const el = document.getElementById(field);
        if (el) state[field] = el.value;
    }
    localStorage.setItem('openwrt_builder_state', JSON.stringify(state));
}

function setCustomScriptVisible(show) {
    const el = document.getElementById("customScriptInput");
    const target = el.closest("[data-clear-wrap]") || el;
    target.style.display = show ? "block" : "none";
}

function loadFromLocalStorage() {
    const saved = localStorage.getItem('openwrt_builder_state');
    if (saved) {
        try {
            const state = JSON.parse(saved);
            for (const field of formFields) {
                const el = document.getElementById(field);
                if (el && state[field]) el.value = state[field];
            }
            if (state.scriptsInput === '99-custom') {
                setCustomScriptVisible(true);
            }
        } catch (e) { console.error("Failed to load local state", e); }
    }
}

// ============================================
// 4. CONTROLLER (Init & Events)
// ============================================

document.addEventListener("DOMContentLoaded", async () => {
    // 1. Setup UI and Github Link
    updateTokenUI();

    // Enrich older saves (plain-string tokens) with login/avatar/expiry so the chip can show the username
    try {
        const stored = readStoredToken();
        if (stored && (!stored.login || !("avatar" in stored))) {
            verifyToken(stored.token).then(result => {
                if (!result.ok) return;
                writeStoredToken({
                    ...stored,
                    login: result.login,
                    avatar: result.avatar_url,
                    scopes: result.scopes,
                    fineGrained: result.fineGrained,
                    expires: result.expires,
                    saved_at: stored.saved_at || Date.now()
                });
                updateTokenUI();
            });
        }
    } catch (e) { /* offline / rate-limited: chip keeps showing whatever we have */ }

    // Init custom dropdowns and combobox
    initCustomSelect("versionInput");
    initCustomSelect("scriptsInput");
    initCustomCombobox("modelInput");
    initTokenInput("packagesInput", { autocomplete: true, label: "Selected packages" });
    initTokenInput("disabled_servicesInput", { label: "Disabled services" });
    attachClearButton(document.getElementById("modelInput"));
    attachClearButton(document.getElementById("customScriptInput"), { align: "top" });

    const { owner, repo, branch } = await fetchRepo();
    document.getElementById("repoUrl").href = `https://github.com/${owner}/${repo}/tree/${branch}/files/etc/uci-defaults`;
    const tokenRepoName = document.getElementById("tokenRepoName");
    if (tokenRepoName) tokenRepoName.textContent = repo;

    // 2. Fetch independent dropdown data first (Versions and Scripts)
    const versionsPromise = fetchOpenWrtVersions();
    const scriptsPromise = fetchAvailableScripts();

    const [versions, scripts] = await Promise.all([versionsPromise, scriptsPromise]);

    renderDropdown("versionInput", versions);
    renderDropdown("scriptsInput", scripts); // Render scripts BEFORE restoring state
    
    // 3. CRITICAL FIX: Restore state now that ALL options actually exist in the DOM
    loadFromLocalStorage();
    await loadFromURL();
    rebuildCustomSelect("versionInput");
    rebuildCustomSelect("scriptsInput");

    // 4. Fetch the model list for whichever version is currently selected (restored or default)
    const currentVersion = document.getElementById("versionInput").value || versions[0];
    const models = await fetchModelsForVersion(currentVersion);
    renderModelDatalist(models);

    // 5. Resolve model selection (profile slug or display name) against the fetched model list
    const modelInputEl = document.getElementById("modelInput");
    const profileInputEl = document.getElementById("profileInput");
    const rawModel = profileInputEl.value || modelInputEl.value;
    if (rawModel) {
        const options = Array.from(document.getElementById("modelOptions").options);
        const option = options.find(o => o.dataset.profile === rawModel) || options.find(o => o.value === rawModel);
        if (option) {
            modelInputEl.value = option.value;
            profileInputEl.value = option.dataset.profile;
            document.getElementById("targetInput").value = option.dataset.target;
        } else {
            console.error("Model/profile from restored state not found for this version:", rawModel);
            if (!modelInputEl.value) profileInputEl.value = "";
        }
        updateBuildInfoDisplay();
    }

    // 6. General Auto-save bindings
    formFields.forEach(field => {
        const el = document.getElementById(field);
        if (el) {
            el.addEventListener('input', saveToLocalStorage);
            el.addEventListener('change', saveToLocalStorage);
        }
    });

    // 7. Specific Input Events
    document.getElementById("versionInput").addEventListener("change", async function() {
        renderModelDatalist(await fetchModelsForVersion(this.value));
        
        // Refresh model data for the new version
        const currentModel = document.getElementById("modelInput").value;
        const option = Array.from(document.getElementById("modelOptions").options).find(o => o.value === currentModel);
        if (option) {
            document.getElementById("targetInput").value = option.dataset.target;
            document.getElementById("profileInput").value = option.dataset.profile;
        } else {
            const modelInput = document.getElementById("modelInput");
            modelInput.value = '';
            modelInput.dispatchEvent(new Event('input', { bubbles: true }));
            document.getElementById("targetInput").value = '';
            document.getElementById("profileInput").value = '';
            document.getElementById("buildInfoContainer").style.display = "none";
        }
        
        saveToLocalStorage();
        updateBuildInfoDisplay();
    });

    document.getElementById("modelInput").addEventListener("input", function() {
        const option = Array.from(document.getElementById("modelOptions").options).find(o => o.value === this.value);
        
        if (option) {
            document.getElementById("targetInput").value = option.dataset.target;
            document.getElementById("profileInput").value = option.dataset.profile;
            updateBuildInfoDisplay();
            saveToLocalStorage();
        } else {
            document.getElementById("targetInput").value = '';
            document.getElementById("profileInput").value = '';
            document.getElementById("buildInfoContainer").style.display = "none";
        }
    });

    document.getElementById("scriptsInput").addEventListener("change", function() {
        const customInput = document.getElementById("customScriptInput");
        setCustomScriptVisible(this.value === "99-custom");
        if (this.value === "99-custom" && !customInput.value) {
            customInput.placeholder = '#!/bin/sh\n# root_password=""\nif [ -n "$root_password" ]; then\n  (echo "$root_password"; sleep 1; echo "$root_password") | passwd > /dev/null\nfi\nuci commit';
        }
    });

    ['packagesInput', 'disabled_servicesInput'].forEach(id => {
        document.getElementById(id)?.addEventListener('change', e => e.target.blur());
    });

    // Resume tracking an in-progress build after reload
    try {
        const active = JSON.parse(localStorage.getItem("openwrt_active_run") || "null");
        const savedToken = getToken();
        if (active && active.run_id && savedToken) {
            buildProgressStart = Date.now();
            showBuildProgress(active.owner, active.repo, active.run_id);
            trackBuildRun(active.owner, active.repo, active.run_id, savedToken);
        }
    } catch (e) { /* corrupted state, ignore */ }
});

async function runWorkflow(event) {
    event.preventDefault();
    const token = getToken();
    if (!token) {
        setupToken();
        return setTokenStatus("error", "Save a GitHub token to run builds.");
    }

    const { owner, repo, branch } = await fetchRepo();
    const shareURL = await buildShareURL();

    const inputs = {
        model: document.getElementById("profileInput").value,
        version: document.getElementById("versionInput").value,
        packages: document.getElementById("packagesInput").value.trim(),
        device_packages: (window.devicePkgs || "").trim(),
        disabled_services: document.getElementById("disabled_servicesInput").value,
        scripts: document.getElementById("scriptsInput").value,
        customScripts: document.getElementById("customScriptInput").value,
        target: document.getElementById("targetInput").value,
        share_url: shareURL
    };

    const triggerRes = await fetch(`https://api.github.com/repos/${owner}/${repo}/actions/workflows/build.yml/dispatches`, {
        method: "POST",
        headers: { "Authorization": `Bearer ${token}`, "Accept": "application/vnd.github+json", "Content-Type": "application/json" },
        body: JSON.stringify({ ref: branch, inputs })
    });

    if (!triggerRes.ok) {
        console.error("Dispatch failed", triggerRes.status, await triggerRes.text().catch(() => ""));
        if (triggerRes.status === 401 || triggerRes.status === 403) {
            setProgressFailed("Token rejected", "GitHub rejected your token. Save a valid token and retry.");
            openTokenError("GitHub rejected your token — save a valid one.");
        } else {
            alert(`Failed to trigger workflow (HTTP ${triggerRes.status}). Check console.`);
        }
        return;
    }

    const dispatchTime = Date.now();
    buildProgressStart = dispatchTime;
    showBuildProgress(owner, repo, null);
    setProgress(2, "Workflow dispatched…", "Finding your run");

    let runId;
    try {
        runId = await findDispatchedRun(owner, repo, token, dispatchTime);
    } catch (e) {
        setProgressFailed("Unauthorized", "GitHub rejected your token. Save a valid token and retry.");
        openTokenError("GitHub rejected your token — save a valid one.");
        return;
    }
    if (!runId) {
        setProgressFailed("Run not found", "Dispatched, but the run did not appear. Check the Actions tab on GitHub.");
        return;
    }
    localStorage.setItem("openwrt_active_run", JSON.stringify({ owner, repo, run_id: runId }));
    showBuildProgress(owner, repo, runId);
    trackBuildRun(owner, repo, runId, token);
}

let buildProgressTimer = null;
let buildProgressStart = 0;

function apiHeaders(token) {
    return { "Authorization": `Bearer ${token}`, "Accept": "application/vnd.github+json" };
}

const ghEtagCache = new Map();

async function ghGet(url, token) {
    const headers = apiHeaders(token);
    const cached = ghEtagCache.get(url);
    if (cached && cached.etag) headers["If-None-Match"] = cached.etag;
    const res = await fetch(url, { headers });
    if (res.status === 304 && cached) {
        return { ok: true, status: 304, data: cached.data };
    }
    if (!res.ok) return { ok: false, status: res.status, data: null };
    let data = null;
    try { data = await res.json(); } catch (e) { data = null; }
    const etag = res.headers.get("ETag");
    if (etag && data) ghEtagCache.set(url, { etag, data });
    return { ok: true, status: res.status, data };
}

function showBuildProgress(owner, repo, runId) {
    const card = document.getElementById("buildProgress");
    if (!card) return;
    card.style.display = "flex";
    const result = document.getElementById("buildResult");
    if (result) {
        result.style.display = "none";
        const filesBox = document.getElementById("buildResultFiles");
        if (filesBox) filesBox.innerHTML = "";
    }
    const link = document.getElementById("buildProgressLink");
    if (link) link.href = runId
        ? `https://github.com/${owner}/${repo}/actions/runs/${runId}`
        : `https://github.com/${owner}/${repo}/actions`;
    card.scrollIntoView({ block: "nearest", behavior: "smooth" });
}

function setProgressIcon(mode) {
    const spinner = document.getElementById("buildProgressSpinner");
    const icon = document.getElementById("buildProgressIcon");
    if (spinner) spinner.hidden = mode !== "working";
    if (icon) {
        icon.style.display = mode === "working" ? "none" : "";
        icon.classList.remove("text-primary", "text-tertiary", "text-error");
        if (mode === "done") { icon.textContent = "check_circle"; icon.classList.add("text-tertiary"); }
        else if (mode === "error") { icon.textContent = "error"; icon.classList.add("text-error"); }
        else { icon.textContent = ""; icon.classList.add("text-primary"); }
    }
}

function setProgressBarState(bar, state) {
    if (!bar) return;
    if (state === "error") {
        bar.style.setProperty("--mtrl-sys-color-primary", "rgb(var(--error))");
        bar.style.setProperty("--mtrl-sys-color-stop", "rgb(var(--error))");
    } else {
        bar.style.removeProperty("--mtrl-sys-color-primary");
        bar.style.removeProperty("--mtrl-sys-color-stop");
    }
    // material caches theme colours until an observed theme attribute changes
    bar.setAttribute("data-theme-mode", state === "error" ? "error" : "default");
}

function setProgress(pct, label, detail) {
    const clamped = Math.max(0, Math.min(100, Math.round(pct)));
    const bar = document.getElementById("buildProgressBar");
    if (bar) {
        bar.value = clamped;
        setProgressBarState(bar, "working");
    }
    const labelEl = document.getElementById("buildProgressLabel");
    if (labelEl) labelEl.textContent = label;
    const detailEl = document.getElementById("buildProgressDetail");
    if (detailEl) detailEl.textContent = detail;
    const pctEl = document.getElementById("buildProgressPct");
    if (pctEl) pctEl.textContent = clamped + "%";
    setProgressIcon("working");
}

function setProgressDone(label, detail) {
    setProgress(100, label, detail);
    setProgressIcon("done");
}

function setProgressFailed(label, detail) {
    const labelEl = document.getElementById("buildProgressLabel");
    if (labelEl) labelEl.textContent = label;
    const detailEl = document.getElementById("buildProgressDetail");
    if (detailEl) detailEl.textContent = detail;
    const bar = document.getElementById("buildProgressBar");
    setProgressBarState(bar, "error");
    setProgressIcon("error");
}

function formatElapsed(ms) {
    const s = Math.floor(ms / 1000);
    const m = Math.floor(s / 60);
    if (m < 1) return s + "s";
    const h = Math.floor(m / 60);
    if (h < 1) return m + "m " + (s % 60) + "s";
    return h + "h " + (m % 60) + "m";
}

async function findDispatchedRun(owner, repo, token, since, attempts = 10) {
    const sinceIso = new Date(since - 60000).toISOString();
    for (let i = 0; i < attempts; i++) {
        let res;
        try {
            res = await ghGet(`https://api.github.com/repos/${owner}/${repo}/actions/workflows/build.yml/runs?event=workflow_dispatch&per_page=5`, token);
        } catch (e) { await new Promise(r => setTimeout(r, 5000)); continue; }
        if (res.status === 401 || res.status === 403) throw new Error("unauthorized");
        if (res.ok && res.data) {
            const run = (res.data.workflow_runs || []).find(r => r.created_at >= sinceIso);
            if (run) return run.id;
        }
        await new Promise(r => setTimeout(r, 5000));
    }
    return null;
}

async function trackBuildRun(owner, repo, runId, token) {
    if (buildProgressTimer) { clearInterval(buildProgressTimer); buildProgressTimer = null; }
    if (!buildProgressStart) buildProgressStart = Date.now();
    let finished = false;

    const tick = async () => {
        let jobsRes;
        try {
            jobsRes = await ghGet(`https://api.github.com/repos/${owner}/${repo}/actions/runs/${runId}/jobs?per_page=10`, token);
        } catch (e) { return; }
        if (jobsRes.status === 401 || jobsRes.status === 403) {
            finished = true;
            if (buildProgressTimer) { clearInterval(buildProgressTimer); buildProgressTimer = null; }
            localStorage.removeItem("openwrt_active_run");
            setProgressFailed("Token rejected", "GitHub rejected your token. Save a valid token and retry.");
            openTokenError("GitHub rejected your token — save a valid one.");
            return;
        }
        if (!jobsRes.ok || !jobsRes.data) return;
        const jobsData = jobsRes.data;
        const jobs = jobsData.jobs || [];
        const elapsed = "elapsed " + formatElapsed(Date.now() - buildProgressStart);
        if (!jobs.length) { setProgress(2, "Queued…", "Waiting for a runner · " + elapsed); return; }
        const job = jobs[0];
        const link = document.getElementById("buildProgressLink");
        if (link && job.html_url) link.href = job.html_url;
        const steps = job.steps || [];
        if (job.status === "completed") {
            finished = true;
            if (buildProgressTimer) { clearInterval(buildProgressTimer); buildProgressTimer = null; }
            localStorage.removeItem("openwrt_active_run");
            if (job.conclusion === "success") {
                setProgressDone("Build completed", "Finished in " + formatElapsed(Date.now() - buildProgressStart) + " · release published on GitHub");
                loadBuildResult(owner, repo);
            } else {
                const failedStep = steps.find(s => s.conclusion === "failure");
                setProgressFailed("Build " + (job.conclusion || "did not succeed"), (failedStep ? "Failed at: " + failedStep.name + " · " : "") + elapsed);
            }
            return;
        }
        if (job.status === "queued") { setProgress(2, "Queued…", "Waiting for a runner · " + elapsed); return; }
        const done = steps.filter(s => s.status === "completed").length;
        const total = steps.length || 1;
        const current = steps.find(s => s.status === "in_progress");
        const pct = Math.max(5, Math.round((done / total) * 100));
        setProgress(pct, current ? `Step ${done + 1}/${total}: ${current.name}` : `Step ${done}/${total} finished…`, elapsed);
    };

    await tick();
    if (!finished) buildProgressTimer = setInterval(tick, 10000);
}

function copyTextFallback(text) {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.setAttribute("readonly", "");
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    try { document.execCommand("copy"); } catch (e) { /* ignore */ }
    ta.remove();
}

async function copyText(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
        try {
            await navigator.clipboard.writeText(text);
            return;
        } catch (e) { /* fall through to legacy path */ }
    }
    copyTextFallback(text);
}

function showCopied(btn) {
    if (!btn) return;
    if (!btn.dataset.label) btn.dataset.label = btn.textContent.trim();
    btn.textContent = "copied";
    clearTimeout(btn._copiedTimer);
    btn._copiedTimer = setTimeout(() => {
        btn.textContent = btn.dataset.label;
    }, 2000);
}

async function copySha(btn) {
    showCopied(btn);
    await copyText(btn.dataset.sha || "");
}

async function copyUpgradeCommand(btn) {
    const url = btn.dataset.url || "";
    const hash = btn.dataset.sha || "";
    const cmd = `U="${url}"; H="${hash}"; F=/tmp/fw.bin; wget -O "$F" "$U" && echo "$H  $F" | sha256sum -c - && sysupgrade -v "$F"`;
    showCopied(btn);
    await copyText(cmd);
}

async function loadBuildResult(owner, repo) {
    const box = document.getElementById("buildResult");
    const filesBox = document.getElementById("buildResultFiles");
    if (!box || !filesBox) return;

    try {
        const releasesUrl = `https://api.github.com/repos/${owner}/${repo}/releases/latest`;
        const token = getToken();
        let release = null;

        if (token) {
            const res = await ghGet(releasesUrl, token);
            if (res.ok) release = res.data;
        } else {
            const res = await fetch(releasesUrl);
            if (res.ok) release = await res.json();
        }
        if (!release || !release.body) return;

        // Rows generated by checksums_table in build.yml:
        // | `hash`<br>[filename](url) |
        const rows = [];
        const re = /\|\s*`([a-f0-9]{64})`<br>\[([^\]]+)\]\((https:\/\/[^)\s]+)\)\s*\|/g;
        let m;
        while ((m = re.exec(release.body)) !== null) rows.push({ sha256: m[1], file: m[2], url: m[3] });
        if (!rows.length) return;

        filesBox.innerHTML = rows.map(f => {
            const isUpgradeImage = /(sysupgrade|combined)/i.test(f.file);
            const upgradeBtn = isUpgradeImage ? `
                    <m-button type="button" variant="outlined" size="xs" data-sha="${f.sha256}" data-url="${f.url}" onclick="copyUpgradeCommand(this)" title="Copy upgrade command" class="m-btn-tiny">upgrade</m-button>` : "";
            return `
            <div class="flex items-center justify-between gap-2 bg-surface-container rounded-lg px-2.5 py-1.5 border border-outline-variant/10">
                <a href="${f.url}" class="text-[11px] font-mono text-primary hover:underline truncate min-w-0">${f.file}</a>
                <div class="flex items-center gap-1.5 shrink-0">
                    <code title="${f.sha256}" class="text-[10px] font-mono text-on-surface-variant cursor-default">${f.sha256.slice(0, 16)}…</code>
                    <m-button type="button" variant="outlined" size="xs" data-sha="${f.sha256}" onclick="copySha(this)" title="Copy SHA-256" class="m-btn-tiny">sha256</m-button>${upgradeBtn}
                </div>
            </div>`;
        }).join("");

        const releaseLink = document.getElementById("buildResultReleaseLink");
        if (releaseLink) releaseLink.href = release.html_url;
        box.style.display = "flex";
    } catch (e) {
        console.error("Failed to load build result", e);
    }
}

// ============================================
// 4a. TOKEN (storage, verification, modal)
// ============================================

const TOKEN_KEY = "github_token";

function readStoredToken() {
    const raw = localStorage.getItem(TOKEN_KEY);
    if (!raw) return null;
    if (raw.trim().startsWith("{")) {
        try { return JSON.parse(raw); } catch (e) { return null; }
    }
    return { token: raw, saved_at: null }; // legacy plain-string token
}

function writeStoredToken(info) {
    localStorage.setItem(TOKEN_KEY, JSON.stringify(info));
}

function getToken() {
    const info = readStoredToken();
    return info && info.token && info.token.startsWith("github_pat_") ? info.token : null;
}

function maskToken(token) {
    return token.length > 12 ? `${token.slice(0, 4)}••••••••${token.slice(-4)}` : "••••";
}

function setTokenStatus(kind, msg) {
    const el = document.getElementById("tokenStatus");
    if (!el) return;
    el.textContent = msg || "";
    el.hidden = !msg;
    const tone = kind === "error" ? "text-error" : kind === "success" ? "text-tertiary" : "text-on-surface-variant";
    el.className = `text-[12px] font-medium ${tone}`;
}

function tokenExpiryState(info) {
    if (!info || !info.expires) return "unknown";
    const ms = new Date(info.expires).getTime() - Date.now();
    if (isNaN(ms)) return "unknown";
    if (ms <= 0) return "expired";
    if (ms < 14 * 24 * 60 * 60 * 1000) return "soon";
    return "ok";
}

async function checkRepoScope(headers, owner, repo) {
    try {
        const res = await fetch("https://api.github.com/user/repos?per_page=100&visibility=private&affiliation=owner,collaborator,organization_member", { headers });
        if (!res.ok) return null;
        const repos = await res.json().catch(() => null);
        if (!Array.isArray(repos)) return null;
        const target = `${owner}/${repo}`.toLowerCase();
        return repos.some(r => r && typeof r.full_name === "string" && r.full_name.toLowerCase() !== target);
    } catch (e) {
        return null;
    }
}

async function verifyToken(token) {
    const headers = apiHeaders(token);
    const noAccess = (reason, checks = { actionsWrite: false }) => ({ ok: false, reason, checks });
    let res;
    try {
        res = await fetch("https://api.github.com/user", { headers });
    } catch (e) {
        return noAccess("Could not reach api.github.com — check your connection.");
    }
    if (res.status === 401) return noAccess("GitHub rejected this token (401). Check for extra spaces or create a new one.");
    if (res.status === 403) {
        const remaining = res.headers.get("x-ratelimit-remaining");
        return noAccess(remaining === "0" ? "GitHub API rate limit hit — wait a minute and try again." : "GitHub refused the request (403) — the token lacks permission.");
    }
    if (!res.ok) return noAccess(`GitHub responded with ${res.status}. Try again.`);

    const user = await res.json().catch(() => ({}));
    // Classic PATs return an x-oauth-scopes header; fine-grained PATs do not.
    // Only fine-grained tokens are supported.
    if (res.headers.get("x-oauth-scopes") !== null) {
        return noAccess("Classic tokens are no longer supported. Create a fine-grained token with Actions: read & write.");
    }
    const expiresRaw = res.headers.get("x-oauth-token-expiration");
    let expires = null;
    if (expiresRaw) {
        const d = new Date(expiresRaw);
        if (!isNaN(d)) expires = d.toISOString();
    }

    const { owner, repo } = await fetchRepo();

    // Fine-grained PAT permissions are not exposed by the API, and read endpoints
    // can succeed on public repos without permission. Probe the dispatch endpoint
    // without a ref: 422 means permission passed validation, while 403/404 means
    // the token cannot dispatch workflows. No workflow can run without a ref.
    let dispatchRes;
    try {
        dispatchRes = await fetch(`https://api.github.com/repos/${owner}/${repo}/actions/workflows/build.yml/dispatches`, {
            method: "POST",
            headers: { ...headers, "Content-Type": "application/json" },
            body: JSON.stringify({})
        });
    } catch (e) {
        return noAccess("Could not reach api.github.com — check your connection.");
    }
    if (dispatchRes.status === 401) return noAccess("GitHub rejected this token (401). Check for extra spaces or create a new one.");
    if (dispatchRes.status === 403) {
        const remaining = dispatchRes.headers.get("x-ratelimit-remaining");
        if (remaining === "0") return noAccess("GitHub API rate limit hit — wait a minute and try again.");
        return noAccess(`Token lacks Actions: read & write access to ${owner}/${repo}.`);
    }
    if (dispatchRes.status === 404) return noAccess(`Token cannot access ${owner}/${repo} or its build workflow.`);
    if (dispatchRes.status !== 422) return noAccess(`Unexpected response while checking Actions access (${dispatchRes.status}).`);

    // GitHub does not expose a token's Repository access setting directly.
    // Fine-grained tokens always have read-only access to public repos, so
    // other private repos are the reliable signal of broad repository access.
    const repoAccessWarning = (await checkRepoScope(headers, owner, repo)) === true;

    return {
        ok: true,
        login: user.login || "GitHub user",
        avatar_url: user.avatar_url || null,
        scopes: [],
        expires,
        fineGrained: true,
        checks: { actionsWrite: true, metadataRead: true, repoAccessWarning }
    };
}

function tokenInitials(name) {
    const s = (name || "GitHub").trim();
    const caps = s.match(/[A-Z]/g);
    if (caps && caps.length >= 2) return caps.slice(0, 2).join("");
    const parts = s.split(/[\s_-]+/).filter(Boolean);
    if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
    return s.slice(0, 2).toUpperCase();
}

function setTokenBadge(tone, text) {
    const badge = document.getElementById("tokenVerifyBadge");
    const icon = document.getElementById("tokenVerifyBadgeIcon");
    const label = document.getElementById("tokenVerifyBadgeText");
    if (!badge) return;
    const tones = {
        ok: "bg-tertiary/15 text-tertiary",
        error: "bg-error/15 text-error",
        neutral: "bg-surface-container text-on-surface-variant"
    };
    badge.className = `inline-flex items-center gap-1.5 h-8 px-3 rounded-full text-[12px] font-medium shrink-0 ${tones[tone] || tones.neutral}`;
    if (icon) {
        icon.textContent = tone === "ok" ? "check_circle" : tone === "error" ? "error" : "help";
        icon.style.fontVariationSettings = tone === "neutral" ? "'FILL' 0" : "'FILL' 1";
    }
    if (label) label.textContent = text;
}

function setAccessChip(id, verified, okTitle, failedTitle) {
    const chip = document.getElementById(id);
    if (!chip) return;
    const dot = document.getElementById(id + "Dot");
    const ok = verified === true;
    const failed = verified === false;
    chip.className = `inline-flex items-center gap-1.5 h-7 px-2.5 rounded-lg border text-[11px] font-medium ${
        ok ? "border-outline-variant text-on-surface"
            : failed ? "border-error/30 text-error"
                : "border-outline-variant/60 text-on-surface-variant"
    }`;
    chip.title = ok ? okTitle : failed ? failedTitle : "Not checked yet - run Re-verify";
    if (dot) dot.className = `w-1.5 h-1.5 rounded-full ${ok ? "bg-tertiary" : failed ? "bg-error" : "bg-outline"}`;
}

function renderTokenChecks(checks) {
    const c = checks || {};
    setAccessChip("tokenCheckActionsWrite", c.actionsWrite,
        "Verified: token can read and dispatch workflows",
        "Token cannot read & write Actions");
    setAccessChip("tokenCheckMetadata", c.metadataRead,
        "Verified: token can read repository metadata",
        "Metadata: read is required for repository access");
}

function showTokenWarn(tone, msg) {
    const warn = document.getElementById("tokenWarn");
    const text = document.getElementById("tokenWarnText");
    if (!warn || !text) return;
    warn.style.display = "flex";
    warn.className = `items-center gap-2 rounded-2xl px-4 py-3 text-[13px] font-medium ${tone === "error" ? "bg-error-container text-on-error-container" : "bg-error/10 text-error"}`;
    text.textContent = msg;
}

function hideTokenWarn() {
    const warn = document.getElementById("tokenWarn");
    if (warn) warn.style.display = "none";
}

function resetTokenVisibility() {
    const input = document.getElementById("tokenInput");
    const icon = document.getElementById("tokenVisibilityIcon");
    const btn = document.getElementById("tokenVisibilityBtn");
    if (input) input.type = "password";
    if (icon) icon.textContent = "visibility";
    if (btn) btn.setAttribute("aria-label", "Show token");
}

function showTokenEdit(allowCancel) {
    const connected = document.getElementById("tokenConnectedView");
    const edit = document.getElementById("tokenEditView");
    const cancel = document.getElementById("tokenCancelBtn");
    const confirmBar = document.getElementById("removeConfirmBar");
    const footer = document.getElementById("tokenConnectedFooter");
    if (connected) connected.hidden = true;
    if (edit) edit.hidden = false;
    if (cancel) cancel.hidden = !allowCancel;
    if (confirmBar) confirmBar.hidden = true;
    if (footer) footer.hidden = false;
    const input = document.getElementById("tokenInput");
    if (input) input.value = "";
    resetTokenVisibility();
    const overlay = document.getElementById("tokenOverlay");
    if (input && overlay && overlay.style.display !== "none") {
        setTimeout(() => { if (!edit || !edit.hidden) input.focus(); }, 50);
    }
}

function showTokenConnected() {
    const connected = document.getElementById("tokenConnectedView");
    const edit = document.getElementById("tokenEditView");
    const confirmBar = document.getElementById("removeConfirmBar");
    const footer = document.getElementById("tokenConnectedFooter");
    if (connected) connected.hidden = false;
    if (edit) edit.hidden = true;
    if (confirmBar) confirmBar.hidden = true;
    if (footer) footer.hidden = false;
}

function updateTokenUI() {
    let info = readStoredToken();
    // Classic tokens are unsupported: drop any that predate this change.
    if (info && !info.token.startsWith("github_pat_")) {
        localStorage.removeItem(TOKEN_KEY);
        info = null;
    }
    const state = tokenExpiryState(info);

    const label = document.getElementById("tokenChipLabel");
    if (label) label.textContent = info ? (info.login || "Token saved") : "Setup Token";

    const avatarUrl = info && info.avatar ? info.avatar : null;
    const chipAvatar = document.getElementById("tokenChipAvatar");
    if (chipAvatar) {
        if (avatarUrl) {
            chipAvatar.src = avatarUrl;
            chipAvatar.style.display = "block";
        } else {
            chipAvatar.removeAttribute("src");
            chipAvatar.style.display = "none";
        }
    }
    const chipIcon = document.getElementById("tokenChipIcon");
    if (chipIcon) chipIcon.style.display = avatarUrl ? "none" : "";

    const infoAvatar = document.getElementById("tokenInfoAvatar");
    const infoInitials = document.getElementById("tokenInfoInitials");
    if (infoAvatar && infoInitials) {
        if (avatarUrl) {
            infoAvatar.src = avatarUrl;
            infoAvatar.style.display = "block";
            infoInitials.style.display = "none";
        } else {
            infoAvatar.removeAttribute("src");
            infoAvatar.style.display = "none";
            infoInitials.style.display = "flex";
        }
    }

    const dot = document.getElementById("tokenChipDot");
    if (dot) {
        const bad = !info || state === "expired";
        dot.style.display = bad ? "block" : "none";
        dot.classList.toggle("bg-error", bad);
        dot.classList.toggle("bg-tertiary", !bad);
        dot.title = !info ? "No token saved" : state === "expired" ? "Token expired" : "Token saved";
    }

    if (info) {
        const login = info.login || "Token saved";
        const loginEl = document.getElementById("tokenInfoLogin");
        if (loginEl) loginEl.textContent = login;
        if (infoInitials) infoInitials.textContent = tokenInitials(login);
        const maskEl = document.getElementById("tokenInfoMask");
        if (maskEl) maskEl.textContent = maskToken(info.token);
        const metaEl = document.getElementById("tokenInfoMeta");
        if (metaEl) {
            const saved = info.saved_at ? new Date(info.saved_at) : null;
            metaEl.textContent = saved && !isNaN(saved.getTime())
                ? "Saved " + saved.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })
                : "Saved locally";
        }
        const checks = info.checks || null;
        renderTokenChecks(state === "expired" ? { actionsWrite: false } : checks);
        if (state === "expired") {
            setTokenBadge("error", "Token expired");
        } else if (checks && checks.actionsWrite === false) {
            setTokenBadge("error", "Access issue");
        } else if (checks && checks.actionsWrite === true) {
            setTokenBadge("ok", "Token verified");
        } else {
            setTokenBadge("neutral", "Not re-checked");
        }
    }

    if (state === "expired") {
        showTokenWarn("error", "This token has expired — replace it to keep building.");
    } else {
        const warnings = [];
        if (state === "soon") {
            const exp = new Date(info.expires).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
            warnings.push("This token expires on " + exp + ".");
        }
        const checks = info && info.checks;
        if (checks && checks.repoAccessWarning) {
            const repoName = (document.getElementById("tokenRepoName") || {}).textContent || "this repo";
            warnings.push(`This token can access other private repositories. Set Repository access to Only select repositories → ${repoName}.`);
        }
        if (warnings.length) {
            showTokenWarn("warn", warnings.join(" "));
        } else {
            hideTokenWarn();
        }
    }

    // Show the edit form when no token is saved or the saved one has expired.
    const needSetup = !info || state === "expired";
    if (needSetup) {
        showTokenEdit(!!info);
        if (state === "expired") setTokenStatus("error", "This token has expired — replace it with a new one.");
    } else {
        showTokenConnected();
    }
}

function setupToken() {
    const overlay = document.getElementById("tokenOverlay");
    if (overlay) overlay.style.display = "flex";
    setTokenStatus("info", "");
    updateTokenUI();
}

function closeTokenModal() {
    document.getElementById("tokenOverlay").style.display = "none";
}

function startTokenReplace() {
    setTokenStatus("info", "");
    showTokenEdit(true);
}

function cancelTokenEdit() {
    if (readStoredToken()) {
        setTokenStatus("info", "");
        showTokenConnected();
    } else {
        closeTokenModal();
    }
}

function startTokenRemove() {
    const footer = document.getElementById("tokenConnectedFooter");
    const bar = document.getElementById("removeConfirmBar");
    if (footer) footer.hidden = true;
    if (bar) bar.hidden = false;
}

function cancelTokenRemove() {
    const footer = document.getElementById("tokenConnectedFooter");
    const bar = document.getElementById("removeConfirmBar");
    if (bar) bar.hidden = true;
    if (footer) footer.hidden = false;
}

function confirmTokenRemove() {
    localStorage.removeItem(TOKEN_KEY);
    const bar = document.getElementById("removeConfirmBar");
    if (bar) bar.hidden = true;
    setTokenStatus("info", "Token cleared. Add a new token to continue.");
    updateTokenUI();
}

function toggleTokenVisibility() {
    const input = document.getElementById("tokenInput");
    const icon = document.getElementById("tokenVisibilityIcon");
    const btn = document.getElementById("tokenVisibilityBtn");
    if (!input) return;
    const show = input.type === "password";
    input.type = show ? "text" : "password";
    if (icon) icon.textContent = show ? "visibility_off" : "visibility";
    if (btn) btn.setAttribute("aria-label", show ? "Hide token" : "Show token");
}

async function reverifyToken() {
    const info = readStoredToken();
    if (!info || !info.token) return;
    const btn = document.getElementById("tokenReverifyBtn");
    const icon = document.getElementById("tokenReverifyIcon");
    const label = document.getElementById("tokenReverifyLabel");
    if (btn) btn.disabled = true;
    if (icon) icon.classList.add("animate-spin-icon");
    if (label) label.textContent = "Checking…";

    const result = await verifyToken(info.token);

    if (btn) btn.disabled = false;
    if (icon) icon.classList.remove("animate-spin-icon");
    if (label) label.textContent = "Re-verify";

    if (!result.ok) {
        renderTokenChecks(result.checks);
        setTokenBadge("error", "Verification failed");
        showTokenWarn("error", result.reason || "Could not verify this token.");
        return;
    }

    writeStoredToken({
        ...info,
        login: result.login,
        avatar: result.avatar_url,
        scopes: result.scopes,
        fineGrained: result.fineGrained,
        expires: result.expires,
        checks: result.checks
    });
    updateTokenUI();
    setTokenBadge("ok", "Verified just now");
}

function openTokenError(msg) {
    setupToken();
    showTokenEdit(!!readStoredToken());
    setTokenStatus("error", msg);
    const input = document.getElementById("tokenInput");
    if (input) input.focus();
}

async function saveToken(event) {
    if (event && event.preventDefault) event.preventDefault();
    const input = document.getElementById("tokenInput");
    const btn = document.getElementById("tokenSaveBtn");
    if (!input) return;
    const token = (input.value || "").trim();

    if (!token) return setTokenStatus("error", "Paste a token first.");
    if (!/^github_pat_/.test(token)) return setTokenStatus("error", "Doesn't look like a fine-grained token (expected github_pat_…).");

    if (btn) btn.disabled = true;
    setTokenStatus("info", "Verifying with GitHub…");
    const result = await verifyToken(token);
    if (btn) btn.disabled = false;

    if (!result.ok) {
        setTokenStatus("error", result.reason);
        return;
    }

    writeStoredToken({
        token,
        saved_at: Date.now(),
        login: result.login,
        avatar: result.avatar_url,
        scopes: result.scopes,
        fineGrained: result.fineGrained,
        expires: result.expires,
        checks: result.checks
    });
    input.value = "";
    setTokenStatus("success", `Verified as ${result.login} - token saved.`);
    updateTokenUI();
    if (!(result.checks && result.checks.repoAccessWarning)) {
        setTimeout(closeTokenModal, 1200);
    }
}

document.addEventListener("keydown", e => {
    if (e.key === "Escape") closeTokenModal();
});

// ============================================
// 5. SCRIPT EDITOR
// ============================================
// 5. SCRIPT EDITOR
// ============================================

async function openScriptEditor() {
    const select = document.getElementById("scriptsInput");
    const scriptName = select.value;
    if (!scriptName) {
        alert("Please select a script first");
        return;
    }

    let content;
    if (scriptName === "99-custom") {
        content = document.getElementById("customScriptInput").value || "";
    } else {
        const scriptCacheKey = `script_${scriptName}`;
        const cached = localStorage.getItem(scriptCacheKey);
        const headers = {};
        if (cached) {
            const { etag } = JSON.parse(cached);
            if (etag) headers["If-None-Match"] = etag;
        }

        const { owner, repo, branch } = await fetchRepo();
        try {
            const rawUrl = `https://raw.githubusercontent.com/${owner}/${repo}/${branch}/files/etc/uci-defaults/${scriptName}`;
            const response = await fetch(rawUrl, { headers });
            if (response.status === 304 && cached) {
                content = JSON.parse(cached).data;
            } else {
                if (!response.ok) throw new Error("Failed to fetch");
                content = await response.text();
                const etag = response.headers.get("ETag");
                localStorage.setItem(scriptCacheKey, JSON.stringify({ data: content, etag }));
            }
        } catch (e) {
            alert("Failed to fetch script content from repository");
            return;
        }
    }

    const editorName = document.getElementById("editorScriptName");
    editorName.textContent = scriptName;
    editorName.dataset.script = scriptName === "99-custom" ? "" : scriptName;
    document.getElementById("scriptEditorOverlay").style.display = "flex";

    const [{ EditorView, basicSetup }, { StreamLanguage, foldService, syntaxHighlighting, HighlightStyle }, { shell }, { tags }] = await Promise.all([
        import("https://esm.sh/codemirror@6.0.2"),
        import("https://esm.sh/@codemirror/language@6.12.4"),
        import("https://esm.sh/@codemirror/legacy-modes@6.5.3/mode/shell"),
        import("https://esm.sh/@lezer/highlight@1.2.3"),
    ]);

    if (window.scriptEditor) {
        window.scriptEditor.destroy();
    }

    const customTheme = EditorView.theme({
        "&": {
            backgroundColor: "rgb(var(--surface-container-highest))",
            color: "rgb(var(--on-surface))",
        },
        ".cm-gutters": {
            backgroundColor: "rgb(var(--surface-container))",
            color: "rgb(var(--on-surface-variant))",
            borderRight: "1px solid rgba(var(--outline-variant) / 0.15)",
        },
        ".cm-activeLineGutter": {
            backgroundColor: "rgba(var(--primary) / 0.1)",
        },
        ".cm-activeLine": {
            backgroundColor: "rgba(var(--primary) / 0.05)",
        },
        "&.cm-focused .cm-cursor": {
            borderLeftColor: "rgb(var(--primary))",
        },
        ".cm-matchingBracket": {
            backgroundColor: "rgba(var(--primary) / 0.15)",
            outline: "1px solid rgba(var(--primary) / 0.3)",
        },
    });

    const shellHighlight = HighlightStyle.define([
        { tag: tags.comment, color: "rgb(var(--on-surface-variant))", fontStyle: "italic" },
        { tag: tags.keyword, color: "rgb(var(--primary))", fontWeight: "600" },
        { tag: tags.definitionKeyword, color: "rgb(var(--primary-dim))", fontWeight: "600" },
        { tag: tags.string, color: "rgb(var(--tertiary))" },
        { tag: tags.variableName, color: "rgb(var(--on-surface))" },
        { tag: tags.standard(tags.variableName), color: "rgb(var(--primary-dim))" },
        { tag: tags.number, color: "rgb(var(--error))" },
        { tag: tags.operator, color: "rgb(var(--on-surface-variant))" },
        { tag: tags.punctuation, color: "rgb(var(--outline))" },
        { tag: tags.definition(tags.variableName), color: "rgb(var(--primary))" },
        { tag: tags.typeName, color: "rgb(var(--primary-dim))" },
        { tag: tags.modifier, color: "rgb(var(--on-surface-variant))" },
        { tag: tags.self, color: "rgb(var(--primary))" },
        { tag: tags.atom, color: "rgb(var(--primary))" },
        { tag: tags.bool, color: "rgb(var(--primary))" },
        { tag: tags.invalid, color: "rgb(var(--error))" },
    ]);

    const shellFold = foldService.of((state, lineStart, lineEnd) => {
        const doc = state.doc;
        const line = doc.lineAt(lineStart);
        const indent = line.text.search(/\S/);
        if (indent < 0 || line.number === doc.lines) return null;

        let endLine = line.number + 1;
        let foldable = false;

        for (let i = endLine; i <= doc.lines; i++) {
            const nextLine = doc.line(i);
            const nextIndent = nextLine.text.search(/\S/);
            if (nextIndent < 0) continue;
            if (nextIndent <= indent) break;
            endLine = i;
            foldable = true;
        }

        if (foldable) {
            return { from: lineEnd, to: doc.line(endLine).to };
        }
        return null;
    });

    const parent = document.getElementById("scriptEditorContainer");
    parent.innerHTML = "";

    window.scriptEditor = new EditorView({
        doc: content,
        extensions: [
            basicSetup,
            StreamLanguage.define(shell),
            EditorView.lineWrapping,
            window.matchMedia("(prefers-color-scheme: dark)").matches ? EditorView.darkTheme.of(true) : [],
            customTheme,
            syntaxHighlighting(shellHighlight),
            shellFold,
        ],
        parent
    });

    window.scriptEditor.focus();
}

function saveScriptEditor() {
    if (!window.scriptEditor) return;
    const content = window.scriptEditor.state.doc.toString();
    window.scriptEditor.destroy();
    window.scriptEditor = null;

    const customInput = document.getElementById("customScriptInput");
    customInput.value = content;
    setCustomScriptVisible(true);

    const select = document.getElementById("scriptsInput");
    select.value = "99-custom";
    select.dispatchEvent(new Event("change", { bubbles: true }));
    rebuildCustomSelect("scriptsInput");

    saveToLocalStorage();
    closeScriptEditor();
}

function closeScriptEditor() {
    document.getElementById("scriptEditorOverlay").style.display = "none";
    if (window.scriptEditor) {
        window.scriptEditor.destroy();
        window.scriptEditor = null;
    }
}

document.getElementById("editorScriptName").addEventListener("click", async function () {
    const script = this.dataset.script;
    if (!script) return;
    const { owner, repo, branch } = await fetchRepo();
    window.open(`https://github.com/${owner}/${repo}/blob/${branch}/files/etc/uci-defaults/${script}`, "_blank");
});