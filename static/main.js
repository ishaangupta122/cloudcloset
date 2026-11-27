/* CloudCloset interface. Wardrobe data comes from the AWS API; saved looks live in browser localStorage. */

const categories = ["Top", "Bottom", "Shoes"];
const SAVED_LOOKS_KEY = "cloudcloset.savedLooks";
const $ = (id) => document.getElementById(id);

let items = [];
let activeFilter = "All";
let editId = null;
let selectedFile = null;
let selectedData = null;
let apiUrl = "";
let appReady = false;
let outfitLoaded = false;
let initializationInProgress = false;
let currentOutfit = null;
let savedLooks = loadSavedLooks();

class ServiceError extends Error {
  constructor(kind, message = "", status = 0) {
    super(message);
    this.name = "ServiceError";
    this.kind = kind;
    this.status = status;
  }
}

/* ---------- Saved looks (browser storage only) ---------- */

function loadSavedLooks() {
  try {
    const stored = JSON.parse(localStorage.getItem(SAVED_LOOKS_KEY) || "[]");
    return Array.isArray(stored) ? stored : [];
  } catch {
    return [];
  }
}

function persistSavedLooks() {
  try {
    localStorage.setItem(SAVED_LOOKS_KEY, JSON.stringify(savedLooks));
  } catch {
    showToast("This browser couldn’t store the look.");
  }
  renderSavedLooks();
}

function partOf(item) {
  return {
    item_id: item.item_id,
    category: item.category,
    name: item.name,
    image_url: item.image_url,
  };
}

function saveCurrentLook() {
  const { top, bottom, shoes } = currentOutfit || {};
  if (!top || !bottom || !shoes) {
    showToast("Build a complete look before saving.");
    return;
  }

  const look = {
    id: `${top.item_id}-${bottom.item_id}-${shoes.item_id}`,
    top: partOf(top),
    bottom: partOf(bottom),
    shoes: partOf(shoes),
  };

  if (savedLooks.some((entry) => entry.id === look.id)) {
    showToast("This look is already saved.");
    return;
  }

  savedLooks.unshift(look);
  persistSavedLooks();
  showToast("Look saved.");
}

function renderSavedLooks() {
  $("savedCount").textContent = `Saved looks (${savedLooks.length})`;
  $("savedLookList").innerHTML = savedLooks.length
    ? savedLooks
        .map(
          (look, index) => `
        <article class="saved-look">
          <button class="saved-look-open" data-open-look="${index}" title="Show this look" type="button">
            ${["top", "bottom", "shoes"]
              .map(
                (key) =>
                  `<img src="${escapeHtml(look[key].image_url)}" alt="${escapeHtml(look[key].name)}" />`,
              )
              .join("")}
          </button>
          <button class="icon-action delete-action" data-remove-look="${index}"
            aria-label="Remove saved look" title="Remove saved look" type="button">×</button>
        </article>`,
        )
        .join("")
    : '<div class="empty">Saved looks will appear here.</div>';

  document.querySelectorAll("#savedLookList img").forEach(setImageFallback);
  document.querySelectorAll("[data-open-look]").forEach((button) => {
    button.onclick = () =>
      renderLook(savedLooks[Number(button.dataset.openLook)]);
  });
  document.querySelectorAll("[data-remove-look]").forEach((button) => {
    button.onclick = () => {
      savedLooks.splice(Number(button.dataset.removeLook), 1);
      persistSavedLooks();
    };
  });
}

/* ---------- API ---------- */

async function loadConfig() {
  let response;
  try {
    response = await fetch("/api/config", { cache: "no-store" });
  } catch {
    throw new ServiceError("connection");
  }

  if (!response.ok) {
    throw new ServiceError("configuration", "", response.status);
  }

  let config;
  try {
    config = await response.json();
  } catch {
    throw new ServiceError("configuration");
  }

  if (!config || typeof config.apiUrl !== "string" || !config.apiUrl.trim()) {
    throw new ServiceError("configuration");
  }

  try {
    const parsedUrl = new URL(config.apiUrl.trim());
    if (!(parsedUrl.protocol === "https:" || parsedUrl.protocol === "http:")) {
      throw new Error("Unsupported API URL protocol.");
    }
    apiUrl = config.apiUrl.trim().replace(/\/+$/, "");
  } catch {
    throw new ServiceError("configuration");
  }
}

async function request(path, options = {}) {
  if (!apiUrl) {
    throw new ServiceError("configuration");
  }

  let response;
  try {
    response = await fetch(`${apiUrl}${path}`, options);
  } catch {
    throw new ServiceError("connection");
  }

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new ServiceError("api", data.error || "", response.status);
  }

  hideServiceAlert();
  return data;
}

/* ---------- Helpers ---------- */

function pickRandom(category) {
  const matchingItems = items.filter((item) => item.category === category);
  if (!matchingItems.length) return null;
  return matchingItems[Math.floor(Math.random() * matchingItems.length)];
}

function escapeHtml(value) {
  const entities = {
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  };
  return String(value ?? "").replace(
    /[&<>"']/g,
    (character) => entities[character],
  );
}

function setImageFallback(image) {
  image.onerror = () => {
    image.onerror = null;
    image.src = "/image-unavailable.svg";
  };
}

function showToast(message) {
  const toast = $("toast");
  toast.textContent = message;
  toast.classList.add("show");
  setTimeout(() => toast.classList.remove("show"), 2400);
}

function setStatus(message, isError = false) {
  $("status").textContent = message;
  $("status").className = `status${isError ? " error" : ""}`;
}

/* ---------- Rendering ---------- */

function renderGarment(item) {
  const name = escapeHtml(item.name || item.category);
  const category = escapeHtml(item.category);
  const itemId = escapeHtml(item.item_id);

  return `
    <article class="garment">
      <img src="${escapeHtml(item.image_url)}" alt="${name}" />
      <div class="garmentbody">
        <div class="garmentcat">${category}</div>
        <div class="garmentname" title="${name}">${name}</div>
        <div class="garmentactions">
          <button class="icon-action edit-action" data-edit="${itemId}"
            aria-label="Edit ${name}" title="Edit item" type="button">
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M12 20h9" />
              <path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L8 18l-4 1 1-4Z" />
            </svg>
          </button>
          <button class="icon-action delete-action" data-delete="${itemId}"
            aria-label="Remove ${name}" title="Remove item" type="button">
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M3 6h18M8 6V4h8v2m3 0-1 14H6L5 6m4 4v6m6-6v6" />
            </svg>
          </button>
        </div>
      </div>
    </article>`;
}

function renderWardrobe() {
  const visibleItems =
    activeFilter === "All"
      ? items
      : items.filter((item) => item.category === activeFilter);

  $("itemCount").textContent = `${items.length} pieces in your wardrobe`;
  $("filters").innerHTML = ["All", ...categories]
    .map(
      (category) => `
        <button class="filter ${activeFilter === category ? "active" : ""}"
          data-filter="${category}" type="button">${category}</button>`,
    )
    .join("");

  document.querySelectorAll("[data-filter]").forEach((button) => {
    button.onclick = () => {
      activeFilter = button.dataset.filter;
      renderWardrobe();
    };
  });

  $("wardrobe").innerHTML = visibleItems.length
    ? visibleItems.map(renderGarment).join("")
    : '<div class="empty">No pieces in this category yet.</div>';

  document.querySelectorAll("#wardrobe img").forEach(setImageFallback);
  document.querySelectorAll("[data-edit]").forEach((button) => {
    button.onclick = () => openEdit(button.dataset.edit);
  });
  document.querySelectorAll("[data-delete]").forEach((button) => {
    button.onclick = () => removeItem(button.dataset.delete);
  });
}

function renderOutfitPart(category, item) {
  if (!item) {
    return `
      <div class="part part-empty">
        <div class="thumb thumb-empty">＋</div>
        <div>
          <div class="partlabel">${category}</div>
          <div class="partname">Add a ${category.toLowerCase()}</div>
        </div>
      </div>`;
  }

  const name = escapeHtml(item.name || category);
  return `
    <div class="part">
      <img class="thumb" src="${escapeHtml(item.image_url)}" alt="${name}" />
      <div>
        <div class="partlabel">${category}</div>
        <div class="partname">${name}</div>
      </div>
      <button class="swap-button" title="Choose another ${category}"
        aria-label="Choose another ${category}" data-swap="${category}" type="button">⟳</button>
    </div>`;
}

function renderLook(outfit) {
  currentOutfit = outfit;

  const parts = [
    {
      category: "Top",
      item: outfit.top,
      className: "tryon-top",
      alt: "Top preview",
    },
    {
      category: "Bottom",
      item: outfit.bottom,
      className: "tryon-bottom",
      alt: "Bottom preview",
    },
    {
      category: "Shoes",
      item: outfit.shoes,
      className: "tryon-shoes",
      alt: "Shoes preview",
    },
  ];

  $("stage").innerHTML = `
    <div class="tryon-composition">
      ${parts
        .map(
          ({ item, className, alt }) => `
            <div class="${className}">
              ${item ? `<img src="${escapeHtml(item.image_url)}" alt="${alt}" />` : ""}
            </div>`,
        )
        .join("")}
    </div>`;

  $("lookparts").innerHTML = parts
    .map(({ category, item }) => renderOutfitPart(category, item))
    .join("");

  document
    .querySelectorAll("#lookparts img, #stage img")
    .forEach(setImageFallback);
  document.querySelectorAll("[data-swap]").forEach((button) => {
    button.onclick = () => {
      const category = button.dataset.swap;
      const replacement = pickRandom(category);
      if (!replacement) return;
      renderLook({ ...currentOutfit, [category.toLowerCase()]: replacement });
    };
  });
}

function renderLoadingState() {
  $("itemCount").textContent = "Connecting to your wardrobe…";
  $("stage").innerHTML = `
    <div class="panel-state">
      <strong>Preparing your look</strong>
      <span>Connecting to your wardrobe…</span>
    </div>`;
  $("lookparts").innerHTML =
    '<div class="empty loading-state">Loading outfit suggestions…</div>';
  $("wardrobe").innerHTML =
    '<div class="empty loading-state">Loading your pieces…</div>';
}

function renderUnavailableOutfit() {
  $("stage").innerHTML = `
    <div class="panel-state">
      <strong>Preview unavailable</strong>
      <span>Your look will appear when the service reconnects.</span>
    </div>`;
  $("lookparts").innerHTML =
    '<div class="empty">Outfit suggestions are temporarily unavailable.</div>';
}

function renderUnavailableWardrobe() {
  $("itemCount").textContent = "Wardrobe unavailable";
  $("wardrobe").innerHTML =
    '<div class="empty">Your pieces will appear here when the service reconnects.</div>';
}

async function generateOutfit() {
  try {
    renderLook(await request("/outfit"));
    outfitLoaded = true;
    return true;
  } catch (error) {
    showServiceError(error);
    if (!outfitLoaded) renderUnavailableOutfit();
    return false;
  }
}

/* ---------- Errors ---------- */

function serviceErrorCopy(error) {
  if (error.kind === "configuration") {
    return {
      title: "CloudCloset needs a connection setting",
      message:
        "The site couldn’t load its service configuration. Check the API_URL deployment setting, then try again.",
    };
  }

  if (error.kind === "connection") {
    return {
      title: "We can’t reach CloudCloset right now",
      message:
        "Check your internet connection and try again. If this continues, the service may be offline or its access settings may need attention.",
    };
  }

  if (error.status === 401 || error.status === 403) {
    return {
      title: "Service access needs attention",
      message:
        "CloudCloset couldn’t access the wardrobe service. Please try again later or contact the site owner.",
    };
  }

  if (error.status === 404) {
    return {
      title: "A service route is unavailable",
      message:
        "CloudCloset couldn’t find the requested service. Please try again later or contact the site owner.",
    };
  }

  if (error.status >= 500) {
    return {
      title: "The service is temporarily unavailable",
      message:
        "We couldn’t complete that request. Please try again in a moment. If the problem continues, the site owner may need to check the service configuration.",
    };
  }

  return {
    title: "We couldn’t complete that action",
    message: error.message || "Please check the information and try again.",
  };
}

function showServiceError(error) {
  const copy = serviceErrorCopy(
    error instanceof ServiceError ? error : new ServiceError("connection"),
  );
  $("serviceAlertTitle").textContent = copy.title;
  $("serviceAlertMessage").textContent = copy.message;
  $("serviceAlert").hidden = false;
}

function handleActionError(error, inline = false) {
  if (
    error instanceof ServiceError &&
    error.kind === "api" &&
    error.status >= 400 &&
    error.status < 500 &&
    ![401, 403, 404].includes(error.status)
  ) {
    const message =
      error.message || "Please check the information and try again.";
    if (inline) setStatus(message, true);
    else showToast(message);
    return;
  }

  showServiceError(error);
}

function hideServiceAlert() {
  $("serviceAlert").hidden = true;
}

function setActionsDisabled(disabled) {
  [
    "generate",
    "saveLook",
    "drop",
    "file",
    "itemName",
    "category",
    "add",
    "editFile",
    "editName",
    "editCategory",
    "saveEdit",
  ].forEach((id) => {
    $(id).disabled = disabled;
  });
}

/* ---------- Wardrobe actions ---------- */

function readFile(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

function validateImage(file) {
  if (!file) return false;
  if (file.size > 4 * 1024 * 1024) {
    setStatus("Image must be 4 MB or smaller.", true);
    return false;
  }
  if (!["image/jpeg", "image/png"].includes(file.type)) {
    setStatus("Choose a JPEG or PNG image.", true);
    return false;
  }
  return true;
}

$("drop").onclick = () => $("file").click();
$("file").onchange = async () => {
  const file = $("file").files[0];
  if (!validateImage(file)) return;

  selectedFile = file;
  selectedData = await readFile(file);
  $("preview").src = selectedData;
  $("preview").hidden = false;
  $("dropHint").hidden = true;
};

$("add").onclick = async () => {
  if (!selectedData || !selectedFile) {
    setStatus("Choose a photo first.", true);
    return;
  }

  const title = $("itemName").value.trim();
  if (!title) {
    $("itemName").focus();
    setStatus("Enter an item title before adding this piece.", true);
    return;
  }

  const button = $("add");
  button.disabled = true;
  try {
    const result = await request("/upload", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        image: selectedData.split(",")[1],
        category: $("category").value,
        name: title,
        content_type: selectedFile.type,
      }),
    });

    items.unshift(result.item);
    renderWardrobe();
    await generateOutfit();
    setStatus(`Added ${title} to your wardrobe.`);
    selectedData = null;
    selectedFile = null;
    $("file").value = "";
    $("preview").hidden = true;
    $("dropHint").hidden = false;
    $("itemName").value = "";
  } catch (error) {
    handleActionError(error, true);
  } finally {
    button.disabled = false;
  }
};

function openEdit(id) {
  const item = items.find((entry) => entry.item_id === id);
  if (!item) return;

  editId = id;
  $("editImage").src = item.image_url;
  $("editName").value = item.name || "";
  $("editCategory").value = item.category;
  $("editFile").value = "";
  $("editModal").classList.add("open");
}

$("cancelEdit").onclick = () => $("editModal").classList.remove("open");
$("editFile").onchange = async () => {
  const file = $("editFile").files[0];
  if (!file) return;
  if (!validateImage(file)) {
    $("editFile").value = "";
    showToast("Choose a JPEG or PNG image up to 4 MB.");
    return;
  }
  $("editImage").src = await readFile(file);
};

$("saveEdit").onclick = async () => {
  const title = $("editName").value.trim();
  if (!title) {
    $("editName").focus();
    showToast("Item title is required.");
    return;
  }

  const update = { name: title, category: $("editCategory").value };
  const replacement = $("editFile").files[0];
  try {
    if (replacement) {
      const imageData = await readFile(replacement);
      const result = await request("/upload", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          item_id: editId,
          image: imageData.split(",")[1],
          ...update,
          content_type: replacement.type,
        }),
      });
      items = items.map((item) =>
        item.item_id === editId ? result.item : item,
      );
    } else {
      const result = await request(`/wardrobe/${encodeURIComponent(editId)}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(update),
      });
      items = items.map((item) =>
        item.item_id === editId ? result.item : item,
      );
    }

    renderWardrobe();
    $("editModal").classList.remove("open");
    await generateOutfit();
    showToast("Wardrobe item updated.");
  } catch (error) {
    handleActionError(error);
  }
};

async function removeItem(id) {
  if (!confirm("Remove this piece from your wardrobe?")) return;

  try {
    await request(`/wardrobe/${encodeURIComponent(id)}`, { method: "DELETE" });
    items = items.filter((item) => item.item_id !== id);
    // Drop saved looks that used the removed piece.
    savedLooks = savedLooks.filter(
      (look) =>
        !["top", "bottom", "shoes"].some((key) => look[key]?.item_id === id),
    );
    persistSavedLooks();
    renderWardrobe();
    await generateOutfit();
  } catch (error) {
    handleActionError(error);
  }
}

$("generate").onclick = generateOutfit;
$("saveLook").onclick = saveCurrentLook;

/* ---------- Startup ---------- */

async function initializeApp() {
  if (initializationInProgress) return;
  initializationInProgress = true;
  setActionsDisabled(true);
  $("retryConnection").disabled = true;
  $("retryConnection").textContent = "Reconnecting…";

  if (!appReady) renderLoadingState();
  renderSavedLooks();

  try {
    await loadConfig();
    const wardrobe = await request("/wardrobe");
    items = wardrobe.items || [];
    renderWardrobe();
    appReady = true;
    await generateOutfit();
  } catch (error) {
    showServiceError(error);
    if (!appReady) {
      renderUnavailableWardrobe();
      renderUnavailableOutfit();
    }
  } finally {
    initializationInProgress = false;
    setActionsDisabled(!appReady);
    $("retryConnection").disabled = false;
    $("retryConnection").textContent = "Try again";
  }
}

$("retryConnection").onclick = initializeApp;

initializeApp();
